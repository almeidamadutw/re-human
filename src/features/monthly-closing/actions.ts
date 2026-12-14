"use server";

import { revalidatePath } from "next/cache";
import { getShiftPeriod } from "@/features/shifts/validation";
import { getProfile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import { analyzeMonthlyPoint } from "./model";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const revisionPattern = /^[0-9a-f]{32}$/;
const unavailable = { ok: false, message: "Reabra o fechamento com o acesso de RH da unidade." };

async function getRhClient(unitId: string) {
  const profile = await getProfile();
  return profile?.role === "rh" && profile.unitId === unitId ? getAuthClient() : null;
}

function refreshClosing() {
  revalidatePath("/painel/fechamento-do-ponto");
  revalidatePath("/painel/meu-espelho-de-ponto");
}

export async function closeMonthlyPoint(unitId: string, form: FormData) {
  const client = await getRhClient(unitId);
  if (!client) return unavailable;
  const month = form.get("month");
  const employeeId = form.get("employeeId");
  const revision = form.get("revision");
  const noteInput = form.get("closingNote");
  const note = typeof noteInput === "string" ? noteInput.trim() : "";
  const period = getShiftPeriod(typeof month === "string" ? month : undefined);
  if (month !== period.month || month >= period.today.slice(0, 7) || typeof employeeId !== "string" || !uuidPattern.test(employeeId)
    || typeof revision !== "string" || !revisionPattern.test(revision)) {
    return { ok: false, message: "Selecione um colaborador e um mês já encerrado." };
  }

  const filters = { request_unit_id: unitId, request_month: `${month}-01`, request_employee_id: employeeId };
  const { data: sources, error: readError } = await client.rpc("get_monthly_point_sources", filters);
  if (readError || sources?.length !== 1 || sources[0].revision !== revision) {
    refreshClosing();
    return { ok: false, message: "Os registros deste mês mudaram. Confira o espelho atualizado antes de fechar." };
  }
  const analysis = analyzeMonthlyPoint(sources[0].snapshot, period.today);
  if (!analysis.closingAllowed) {
    refreshClosing();
    return { ok: false, message: "Resolva as pendências de jornada e confira os registros antes de fechar." };
  }

  if (note.length > 500 || (analysis.calculation.issues.length > 0 && !note)) {
    return { ok: false, message: "Informe uma ressalva de até 500 caracteres para os dias sem apuração." };
  }

  const { data, error } = await client.rpc("close_monthly_point", { ...filters, expected_revision: revision, closing_note: note || undefined });
  refreshClosing();
  return error || !data
    ? { ok: false, message: "Não foi possível fechar o mês. Confira os registros atualizados e tente de novo." }
    : { ok: true, message: "Mês fechado. O espelho está disponível para o colaborador." };
}

export async function reopenMonthlyPoint(unitId: string, form: FormData) {
  const client = await getRhClient(unitId);
  if (!client) return unavailable;
  const id = form.get("closingId");
  const input = form.get("reason");
  const reason = typeof input === "string" ? input.trim() : "";
  if (typeof id !== "string" || !uuidPattern.test(id) || !reason || reason.length > 500) {
    return { ok: false, message: "Informe o motivo da reabertura em até 500 caracteres." };
  }

  const { data, error } = await client.rpc("reopen_monthly_point", { request_unit_id: unitId, closing_id: id, reopen_reason: reason });
  refreshClosing();
  return error || !data
    ? { ok: false, message: "Não foi possível reabrir o mês. Atualize a página e confira a situação." }
    : { ok: true, message: "Mês reaberto. Confira os novos registros antes de fechar novamente." };
}
