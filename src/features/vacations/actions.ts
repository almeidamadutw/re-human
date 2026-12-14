"use server";

import { revalidatePath } from "next/cache";
import { isRequestDate } from "@/features/requests/types";
import { getProfile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import { maxVacationBalanceDays, maxVacationNote, type VacationBalanceInput, type VacationCreateInput, type VacationResult, type VacationUpdateInput } from "./types";

const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const stale = "O pedido mudou ou ficou indisponível. Confira os dados atuais.";

function failure(message: string): VacationResult {
  return { ok: false, message };
}

async function authorize(unitId: string) {
  const profile = await getProfile();
  if (!profile) return { error: "Entre novamente para continuar." };
  if (profile.unitId !== unitId) return { error: "A unidade ativa mudou. Reabra a tela de férias para continuar." };
  const client = await getAuthClient();
  return client ? { profile, client } : { error: "Não foi possível acessar os dados de férias." };
}

function complete(message: string): VacationResult {
  revalidatePath("/painel");
  revalidatePath("/painel/ferias");
  revalidatePath("/painel/minhas-ferias");
  revalidatePath("/painel/banco-de-horas");
  revalidatePath("/painel/meu-banco-de-horas");
  return { ok: true, message };
}

export async function saveVacationBalance(unitId: string, input: VacationBalanceInput): Promise<VacationResult> {
  const auth = await authorize(unitId);
  if (!auth.client) return failure(auth.error);
  if (auth.profile.role !== "rh") return failure("Somente o RH da unidade pode registrar o saldo de férias.");
  if (!input || typeof input.employeeId !== "string" || !uuid.test(input.employeeId) ||
    !isRequestDate(input.referenceDate) || (input.periodEnd !== null && (!isRequestDate(input.periodEnd) || input.periodEnd < input.referenceDate)) ||
    !Number.isInteger(input.openingDays) || input.openingDays < 0 || input.openingDays > maxVacationBalanceDays ||
    typeof input.note !== "string" || input.note.trim().length > maxVacationNote ||
    (input.updatedAt !== null && (typeof input.updatedAt !== "string" || input.updatedAt.length > 64 || !Number.isFinite(Date.parse(input.updatedAt))))) {
    return failure("Confira o colaborador, os dias de saldo e as datas do período.");
  }
  const { data, error } = await auth.client.rpc("save_employee_vacation_balance", {
    record_id: input.employeeId, request_unit_id: unitId, balance_reference_date: input.referenceDate,
    balance_opening_days: input.openingDays, balance_period_end: input.periodEnd ?? undefined,
    balance_note: input.note.trim() || undefined, expected_updated_at: input.updatedAt ?? undefined,
  });
  if (error) return failure("Não foi possível salvar o saldo de férias. Tente novamente.");
  if (!data) return { ok: false, refresh: true, message: "O cadastro ou saldo mudou. Reabra o saldo atual e tente novamente." };
  revalidatePath("/painel/ferias");
  revalidatePath("/painel/minhas-ferias");
  return { ok: true, message: "Saldo de férias atualizado." };
}

export async function createVacation(unitId: string, input: VacationCreateInput): Promise<VacationResult> {
  const auth = await authorize(unitId);
  if (!auth.client) return failure(auth.error);
  if (!input || typeof input.id !== "string" || !uuid.test(input.id) ||
    typeof input.employeeId !== "string" || !uuid.test(input.employeeId) ||
    !isRequestDate(input.startDate) || !isRequestDate(input.endDate) || input.endDate < input.startDate) {
    return failure("Confirme o colaborador e informe datas válidas para o período.");
  }
  if (typeof input.note !== "string" || input.note.trim().length > maxVacationNote) {
    return failure("Informe uma observação de até 240 caracteres.");
  }

  const { data, error } = await auth.client.rpc("create_employee_vacation", {
    request_id: input.id,
    record_id: input.employeeId,
    request_unit_id: unitId,
    starts_on: input.startDate,
    ends_on: input.endDate,
    request_note: input.note.trim() || undefined,
  });
  if (error?.code === "23P01") return failure("Já existe um período pendente ou aprovado que coincide com essas datas.");
  if (error) return failure("Não foi possível registrar as férias. Confira os dados e tente novamente.");
  if (!data) return { ok: false, refresh: true, message: stale };
  return complete(auth.profile.role === "rh" ? "Período de férias registrado." : "Solicitação de férias enviada ao RH.");
}

export async function updateVacation(unitId: string, input: VacationUpdateInput): Promise<VacationResult> {
  const auth = await authorize(unitId);
  if (!auth.client) return failure(auth.error);
  if (!input || typeof input.id !== "string" || !uuid.test(input.id) ||
    (input.expectedStatus !== "pendente" && input.expectedStatus !== "aprovada") ||
    (input.status !== "cancelada" && (auth.profile.role !== "rh" || input.expectedStatus !== "pendente" ||
      (input.status !== "aprovada" && input.status !== "recusada"))) ||
    (auth.profile.role === "colaborador" && input.expectedStatus !== "pendente")) {
    return failure("Selecione uma ação disponível para este pedido.");
  }
  if (typeof input.note !== "string" || input.note.trim().length > maxVacationNote) {
    return failure("Informe uma observação de até 240 caracteres.");
  }

  const { data, error } = await auth.client.rpc("update_employee_vacation", {
    request_id: input.id,
    request_unit_id: unitId,
    new_status: input.status,
    expected_status: input.expectedStatus,
    request_note: input.note.trim() || undefined,
  });
  if (error) return failure("Não foi possível atualizar as férias. Tente novamente.");
  if (!data) return { ok: false, refresh: true, message: stale };
  if (input.status === "cancelada") return complete("Período de férias cancelado.");
  return complete(input.status === "aprovada" ? "Solicitação aprovada." : "Solicitação recusada.");
}
