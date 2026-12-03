"use server";

import { revalidatePath } from "next/cache";
import { getProfile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";

export type ImportedPunch = { employeeId: string; date: string; time: string };
export type PunchImportResult =
  | { ok: true; inserted?: number; duplicates: number; newCount: number }
  | { ok: false; error: string };

const maxPunches = 10_000;
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const calendarDate = /^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const clockTime = /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
const denied = "Somente um perfil de RH ativo pode importar ponto na sua unidade.";

function isValidPunch(punch: ImportedPunch) {
  if (!punch || typeof punch !== "object" || Object.keys(punch).length !== 3) return false;
  if (typeof punch.employeeId !== "string" || !uuid.test(punch.employeeId)) return false;
  if (typeof punch.time !== "string" || !clockTime.test(punch.time)) return false;
  if (typeof punch.date !== "string" || !calendarDate.test(punch.date)) return false;

  const date = new Date(`${punch.date}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === punch.date;
}

async function processPunchImport(unitId: string, punches: ImportedPunch[], commit: boolean): Promise<PunchImportResult> {
  const profile = await getProfile();
  if (profile?.role !== "rh") return { ok: false, error: denied };
  if (profile.unitId !== unitId) {
    return { ok: false, error: "A unidade ativa mudou. Abra Ponto e jornada novamente para importar a planilha." };
  }

  if (!Array.isArray(punches) || punches.length === 0 || punches.length > maxPunches) {
    return { ok: false, error: "Envie entre 1 e 10.000 marcações por importação." };
  }

  const rows = [];
  for (const punch of punches) {
    if (!isValidPunch(punch)) {
      return { ok: false, error: "Há marcações com colaborador, data ou horário inválido. Revise o arquivo e os vínculos escolhidos." };
    }
    rows.push({
      employee_id: punch.employeeId.toLowerCase(),
      punch_date: punch.date,
      punch_time: punch.time.length === 5 ? `${punch.time}:00` : punch.time,
    });
  }

  const client = await getAuthClient();
  if (!client) return { ok: false, error: "A conexão com o ponto está indisponível. Tente novamente." };

  const { data, error } = await client.rpc("process_attendance_punch_import", {
    request_unit_id: profile.unitId,
    request_punches: rows,
    commit_import: commit,
  });

  if (error?.code === "22023" || error?.code === "42501" || error?.code === "23503") {
    return { ok: false, error: "Confirme se todos os vínculos selecionados são de colaboradores ativos da sua unidade." };
  }
  if (error || data === null) {
    return { ok: false, error: commit
      ? "Não foi possível concluir a importação. Tente novamente."
      : "Não foi possível verificar as marcações. Tente novamente." };
  }

  if (commit) {
    revalidatePath("/painel/ponto");
    revalidatePath("/painel/meu-ponto");
  }

  return { ok: true, duplicates: punches.length - data, newCount: data, ...(commit ? { inserted: data } : {}) };
}

export async function previewPunchImport(unitId: string, punches: ImportedPunch[]): Promise<PunchImportResult> {
  return processPunchImport(unitId, punches, false);
}

export async function confirmPunchImport(unitId: string, punches: ImportedPunch[]): Promise<PunchImportResult> {
  return processPunchImport(unitId, punches, true);
}
