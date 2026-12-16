"use server";

import { revalidatePath } from "next/cache";
import { getProfile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import { validSetupBatch, type SetupBatch, type SetupResult } from "./types";

export async function initializeTeam(unitId: string, batch: SetupBatch): Promise<SetupResult> {
  const profile = await getProfile();
  if (profile?.role !== "rh" || profile.unitId !== unitId) {
    return { ok: false, message: "Reabra a preparação com o RH da unidade selecionada." };
  }
  if (!validSetupBatch(batch)) return { ok: false, message: "Confira os nomes, saldos e a data de referência antes de confirmar." };
  const client = await getAuthClient();
  const unavailable = "Não foi possível confirmar o resultado. Atualize a equipe ou tente novamente.";
  if (!client) return { ok: false, message: unavailable };
  const { data, error } = await client.rpc("initialize_employee_team", {
    request_unit_id: unitId, changes: batch.changes, balance_date: batch.referenceDate ?? undefined,
  });
  if (error || !data) {
    const row = error?.details && /^\d+$/.test(error.details) ? Number(error.details) : undefined;
    if (error?.code === "23505") return {
      ok: false, row, refresh: true, message: "Já há uma ficha ou um acesso com esse nome. Confira a identidade em Colaboradores. Nenhum item do lote foi gravado.",
    };
    if (error?.code === "40001") return {
      ok: false, row, refresh: true, message: "A ficha, o acesso ou o saldo mudou desde a revisão. Confira os dados atualizados. Nenhum item do lote foi gravado.",
    };
    if (error?.code === "22023") return { ok: false, row, message: "Confira os dados informados. Nenhum item do lote foi gravado." };
    return { ok: false, message: unavailable };
  }
  for (const path of ["preparar-equipe", "colaboradores", "meus-dados", "ferias", "minhas-ferias", "checklist-admissao", "minha-admissao", "relatorios"]) {
    revalidatePath("/painel/" + path);
  }
  return { ok: true, ...data };
}
