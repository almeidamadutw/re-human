"use server";

import { revalidatePath } from "next/cache";
import { isRequestDate } from "@/features/requests/types";
import { getProfile, type Profile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import { maxOccurrenceNote, occurrenceStatuses, occurrenceTypes, type OccurrenceCreateInput, type OccurrenceResult, type OccurrenceUpdateInput } from "./types";

const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const staleResult = { ok: false, refresh: true, message: "A ocorrência mudou ou ficou indisponível. Confira os dados atuais." } as const;

function failure(message: string): OccurrenceResult {
  return { ok: false, message };
}

async function authorize(unitId: string) {
  const profile = await getProfile();
  if (!profile) return { error: "Entre novamente para continuar." };
  if (profile.unitId !== unitId) return { error: "A unidade ativa mudou. Reabra a tela de ocorrências para continuar." };
  const client = await getAuthClient();
  return client ? { profile, client } : { error: "Não foi possível acessar as ocorrências." };
}

function complete(message: string): OccurrenceResult {
  revalidatePath("/painel");
  revalidatePath("/painel/ocorrencias");
  revalidatePath("/painel/minhas-ocorrencias");
  return { ok: true, message };
}

function allowedUpdate(role: Profile["role"], input: OccurrenceUpdateInput) {
  const previous: string = input.expectedStatus;
  if (!Object.hasOwn(occurrenceStatuses, previous) || previous === "cancelada") return false;
  if (role === "colaborador") return previous === "aguardando_justificativa" && input.status === "em_analise";
  if (input.status === "cancelada") return true;
  return (previous === "aguardando_justificativa" || previous === "em_analise") &&
    (input.status === "justificada" || input.status === "nao_justificada");
}

export async function createOccurrence(unitId: string, input: OccurrenceCreateInput): Promise<OccurrenceResult> {
  const auth = await authorize(unitId);
  if (!auth.client) return failure(auth.error);
  if (auth.profile.role !== "rh") return failure("Entre com um perfil de RH para registrar ocorrências.");

  if (!input || typeof input.id !== "string" || !uuid.test(input.id) ||
    typeof input.employeeId !== "string" || !uuid.test(input.employeeId) ||
    !isRequestDate(input.date) || !Object.hasOwn(occurrenceTypes, input.type)) {
    return failure("Selecione o colaborador e o tipo, e informe uma data válida.");
  }
  if (input.minutes !== null && (!Number.isInteger(input.minutes) || input.minutes < 1 || input.minutes > 1440)) {
    return failure("Informe uma duração de 1 a 1.440 minutos.");
  }
  if (typeof input.note !== "string" || input.note.trim().length > maxOccurrenceNote) {
    return failure("Informe uma observação de até 480 caracteres.");
  }

  const { data, error } = await auth.client.rpc("create_employee_occurrence", {
    request_id: input.id,
    record_id: input.employeeId,
    request_unit_id: unitId,
    occurs_on: input.date,
    request_type: input.type,
    request_minutes: input.minutes ?? undefined,
    request_note: input.note.trim() || undefined,
  });
  if (error) return failure("Não foi possível registrar a ocorrência. Confira os dados e tente novamente.");
  return data ? complete("Ocorrência registrada.") : staleResult;
}

export async function updateOccurrence(unitId: string, input: OccurrenceUpdateInput): Promise<OccurrenceResult> {
  const auth = await authorize(unitId);
  if (!auth.client) return failure(auth.error);
  if (!input || typeof input.id !== "string" || !uuid.test(input.id) || !allowedUpdate(auth.profile.role, input)) {
    return failure("Selecione uma ação disponível para esta ocorrência.");
  }
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (input.status === "em_analise" && !note) return failure("Informe sua justificativa.");
  if (note.length > maxOccurrenceNote) return failure("Use até 480 caracteres.");

  const { data, error } = await auth.client.rpc("update_employee_occurrence", {
    request_id: input.id,
    request_unit_id: unitId,
    new_status: input.status,
    expected_status: input.expectedStatus,
    request_note: note || undefined,
  });
  if (error) return failure("Não foi possível atualizar a ocorrência. Tente novamente.");
  if (!data) return staleResult;
  if (input.status === "em_analise") return complete("Justificativa enviada ao RH.");
  if (input.status === "cancelada") return complete("Ocorrência cancelada.");
  return complete("Análise registrada.");
}
