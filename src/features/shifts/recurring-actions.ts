"use server";

import { revalidatePath } from "next/cache";
import { getProfile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import { toShiftTemplate, type RecurringBatch, type RecurringCounts, type RecurringDay, type ShiftTemplate, type TemplateDraft } from "./recurring-types";
import { isCalendarDate } from "./validation";

const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const time = /^([01]\d|2[0-3]):[0-5]\d$/;
const denied = { ok: false, error: "Somente o RH pode gerar escalas para a unidade ativa." } as const;
const changed = { ok: false, error: "O modelo mudou. Atualize a tela antes de continuar." } as const;

function validVersion(value: unknown): value is string {
  return typeof value === "string" && value.length < 64 && Number.isFinite(Date.parse(value));
}

function validTime(value: unknown): value is string {
  return typeof value === "string" && time.test(value);
}

function validDay(day: RecurringDay) {
  if (!day || typeof day !== "object" || !Number.isInteger(day.weekday) || day.weekday < 1 || day.weekday > 7) return false;
  if (!validTime(day.startsAt) || !validTime(day.endsAt) || day.startsAt >= day.endsAt) return false;
  if (day.breakStartsAt === null && day.breakEndsAt === null) return true;
  return validTime(day.breakStartsAt) && validTime(day.breakEndsAt) &&
    day.startsAt < day.breakStartsAt && day.breakStartsAt < day.breakEndsAt && day.breakEndsAt < day.endsAt;
}

async function scopedClient(unitId: string) {
  const profile = await getProfile();
  return profile?.role === "rh" && profile.unitId === unitId ? getAuthClient() : null;
}

export async function saveRecurringTemplate(unitId: string, draft: TemplateDraft): Promise<
  { ok: true; template: ShiftTemplate } | { ok: false; error: string }
> {
  const client = await scopedClient(unitId);
  if (!client) return denied;

  if (!draft || typeof draft.id !== "string" || !uuid.test(draft.id) ||
    (draft.updatedAt !== null && !validVersion(draft.updatedAt)) || typeof draft.name !== "string" ||
    !draft.name.trim() || draft.name.trim().length > 100 || /[\x00-\x1f\x7f]/.test(draft.name) ||
    !Array.isArray(draft.days) || draft.days.length !== 5 || !draft.days.every(validDay) ||
    new Set(draft.days.map((day) => day.weekday)).size !== 5) {
    return { ok: false, error: "Informe um nome e os horários e intervalos válidos de cinco dias diferentes." };
  }

  const { data, error } = await client.rpc("save_shift_template", {
    request_unit_id: unitId,
    template_id: draft.id,
    template_name: draft.name.trim(),
    template_days: draft.days,
    expected_updated_at: draft.updatedAt,
  });
  if (error) return { ok: false, error: "Não foi possível salvar o modelo de escala. Confira os dados e tente novamente." };
  if (!data) return changed;

  revalidatePath("/painel/escalas");
  return { ok: true, template: toShiftTemplate(data) };
}

export async function processRecurringShifts(unitId: string, batch: RecurringBatch, commit: boolean): Promise<
  { ok: true; counts: RecurringCounts } | { ok: false; error: string }
> {
  const client = await scopedClient(unitId);
  if (!client) return denied;
  if (!batch || typeof batch.templateId !== "string" || !uuid.test(batch.templateId) || !validVersion(batch.updatedAt) ||
    typeof commit !== "boolean" || typeof batch.startsOn !== "string" || !isCalendarDate(batch.startsOn) ||
    typeof batch.endsOn !== "string" || !isCalendarDate(batch.endsOn) || batch.endsOn < batch.startsOn ||
    Date.parse(batch.endsOn) - Date.parse(batch.startsOn) > 365 * 86_400_000) {
    return { ok: false, error: "Selecione um modelo e um período válido de até 366 dias." };
  }

  if (!Array.isArray(batch.employeeIds) || batch.employeeIds.length < 1 || batch.employeeIds.length > 200 ||
    !batch.employeeIds.every((id) => typeof id === "string" && uuid.test(id)) ||
    new Set(batch.employeeIds.map((id) => id.toLowerCase())).size !== batch.employeeIds.length) {
    return { ok: false, error: "Selecione de 1 a 200 colaboradores ativos da unidade." };
  }
  if (!Array.isArray(batch.excludedDates) || batch.excludedDates.length > 366 ||
    !batch.excludedDates.every((date) => typeof date === "string" && isCalendarDate(date) &&
      date >= batch.startsOn && date <= batch.endsOn)) {
    return { ok: false, error: "Confira se todas as datas excluídas estão dentro do período." };
  }

  const { data, error } = await client.rpc("process_recurring_shifts", {
    request_unit_id: unitId,
    template_id: batch.templateId,
    expected_updated_at: batch.updatedAt,
    request_employee_ids: batch.employeeIds,
    starts_on: batch.startsOn,
    ends_on: batch.endsOn,
    excluded_dates: [...new Set(batch.excludedDates)],
    commit_shifts: commit,
  });
  if (error?.code === "40001") return changed;
  if (error?.code === "22023") return { ok: false, error: "Confira o período e se todos os colaboradores continuam ativos na unidade." };
  if (error || !data) return { ok: false, error: commit ? "Não foi possível gerar a escala." : "Não foi possível pré-visualizar a escala." };

  if (commit) {
    revalidatePath("/painel/escalas");
    revalidatePath("/painel/minha-escala");
    revalidatePath("/painel/banco-de-horas");
    revalidatePath("/painel/meu-banco-de-horas");
  }
  return { ok: true, counts: data };
}
