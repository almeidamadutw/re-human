"use server";

import { revalidatePath } from "next/cache";
import { getProfile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import {
  isDecisionResult,
  isPointAdjustmentOperation,
  isRequestDate,
  isRequestIntent,
  maxRequestTextLength,
  type CreateRequestInput,
  type DecideRequestInput,
  type PointAdjustmentInput,
  type RequestActionResult,
} from "./types";

const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const clockTime = /^([01]\d|2[0-3]):[0-5]\d$/;
const punchTime = /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
const unitChanged = "A unidade ativa mudou. Abra a tela novamente antes de continuar.";

function failure(message: string): RequestActionResult {
  return { ok: false, message };
}

function complete(message: string): RequestActionResult {
  revalidatePath("/painel");
  revalidatePath("/painel/minhas-solicitacoes");
  revalidatePath("/painel/aprovacoes");
  return { ok: true, message };
}

function completeReview(message: string): RequestActionResult {
  revalidatePath("/painel/meu-banco-de-horas");
  revalidatePath("/painel/banco-de-horas");
  return complete(message);
}

export async function createRequest(unitId: string, input: CreateRequestInput): Promise<RequestActionResult> {
  const profile = await getProfile();
  if (profile?.role !== "colaborador") return failure("Entre com um perfil de colaborador ativo para enviar o pedido.");
  if (profile.unitId !== unitId) return failure(unitChanged);

  if (!input || typeof input.id !== "string" || !uuid.test(input.id) || !isRequestIntent(input.type) || !isRequestDate(input.date)) {
    return failure("Selecione o tipo e informe uma data válida para o pedido.");
  }
  const { id, type, date, minutes, time } = input;
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (!reason || reason.length > maxRequestTextLength) return failure("Informe um motivo de até 240 caracteres.");

  if (type === "compensacao" && (minutes === null || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440 || time !== null)) {
    return failure("Informe a duração da compensação, entre 1 e 1.440 minutos.");
  }
  if (type === "ajuste-ponto" && (minutes !== null || (time !== null && (typeof time !== "string" || !clockTime.test(time))))) {
    return failure("Informe um horário válido para o ajuste.");
  }

  const client = await getAuthClient();
  const unavailable = "Não foi possível enviar a solicitação. Tente novamente.";
  if (!client) return failure(unavailable);

  const { data, error } = await client.rpc("create_employee_request", {
    request_id: id,
    request_unit_id: profile.unitId,
    request_type: type,
    request_date: date,
    request_reason: reason,
    request_minutes: minutes ?? undefined,
    request_time: time ?? undefined,
  });

  if (error || !data) return failure(unavailable);
  return complete("Solicitação enviada para o RH.");
}

export async function decideRequest(unitId: string, input: DecideRequestInput): Promise<RequestActionResult> {
  const profile = await getProfile();
  if (profile?.role !== "rh") return failure("Entre com um perfil de RH ativo para analisar o pedido.");
  if (profile.unitId !== unitId) return failure(unitChanged);

  if (!input || typeof input.id !== "string" || !uuid.test(input.id) || !isDecisionResult(input.result)) {
    return failure("Selecione uma decisão válida para o pedido.");
  }
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > maxRequestTextLength) return failure("Informe uma observação de até 240 caracteres.");

  const client = await getAuthClient();
  const unavailable = "Não foi possível registrar a decisão. Tente novamente.";
  if (!client) return failure(unavailable);

  const { data, error } = await client.rpc("decide_employee_request", {
    request_id: input.id,
    request_unit_id: profile.unitId,
    decision_status: input.result,
    decision_note: note,
  });

  if (error) return failure(unavailable);
  if (!data) {
    return { ok: false, refresh: true, message: "O pedido já foi analisado ou está indisponível nesta unidade." };
  }
  return completeReview(input.result === "aprovada" ? "Solicitação aprovada." : "Solicitação recusada.");
}

export async function recordPointAdjustment(unitId: string, input: PointAdjustmentInput): Promise<RequestActionResult> {
  const profile = await getProfile();
  if (profile?.role !== "rh") return failure("Entre com um perfil de RH ativo para registrar o ajuste.");
  if (profile.unitId !== unitId) return failure(unitChanged);
  if (!input || typeof input.id !== "string" || !uuid.test(input.id) ||
    !isPointAdjustmentOperation(input.operation) || typeof input.approvePending !== "boolean") {
    return failure("Selecione uma operação válida para o ajuste.");
  }

  const { operation, originalTime, effectiveTime } = input;
  if (operation === "adicionar" ? originalTime !== null : typeof originalTime !== "string" || !punchTime.test(originalTime)) {
    return failure("Confira o horário da batida que será corrigida.");
  }
  if (operation === "remover" ? effectiveTime !== null : typeof effectiveTime !== "string" || !punchTime.test(effectiveTime)) {
    return failure("Informe um novo horário válido para a batida.");
  }
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > maxRequestTextLength) return failure("Informe uma observação de até 240 caracteres.");

  const client = await getAuthClient();
  const unavailable = "Não foi possível registrar o ajuste de ponto. Tente novamente.";
  if (!client) return failure(unavailable);

  const { data, error } = await client.rpc("record_employee_point_adjustment", {
    request_id: input.id,
    request_unit_id: profile.unitId,
    operation,
    original_time: originalTime ?? undefined,
    effective_time: effectiveTime ?? undefined,
    approve_pending: input.approvePending,
    decision_note: note,
  });

  if (error?.code === "22023") {
    return failure("Os horários informados não correspondem às batidas disponíveis. Confira o relógio de ponto e os ajustes já aplicados nesse dia.");
  }
  if (error) return failure(unavailable);
  if (!data) {
    return { ok: false, refresh: true, message: "O ajuste já foi registrado ou está indisponível nesta unidade." };
  }
  return completeReview(input.approvePending ? "Solicitação aprovada e ajuste registrado." : "Ajuste registrado para apuração.");
}
