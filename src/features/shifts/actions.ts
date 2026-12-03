"use server";

import { revalidatePath } from "next/cache";
import { getProfile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import type { ShiftActionState } from "./types";
import { readShiftValues } from "./validation";

const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const concurrentChange = "O turno mudou desde que você abriu a tela. Atualize a página e confira a escala.";
const denied = "Somente um perfil de RH ativo pode alterar a escala.";
const unitChanged = "A unidade ativa mudou. Abra a escala novamente antes de alterar o turno.";

function failure(message: string): ShiftActionState {
  return { status: "error", message };
}

function complete(message: string): ShiftActionState {
  revalidatePath("/painel/escalas");
  revalidatePath("/painel/minha-escala");

  return { status: "success", message };
}

function getVersion(input: FormDataEntryValue | null) {
  return typeof input === "string" && input.length < 64 && Number.isFinite(Date.parse(input)) ? input : null;
}

export async function saveShift(unitId: string, _: ShiftActionState, formData: FormData): Promise<ShiftActionState> {
  const profile = await getProfile();
  if (profile?.role !== "rh") return failure(denied);
  if (profile.unitId !== unitId) return failure(unitChanged);

  const submitted = readShiftValues(formData);
  if ("error" in submitted) return failure(submitted.error);
  const { values } = submitted;
  if (!uuid.test(values.employeeId)) return failure("Selecione um colaborador válido.");

  const client = await getAuthClient();
  if (!client) return failure(denied);

  const times = {
    starts_at: values.startsAt,
    ends_at: values.endsAt,
    break_starts_at: values.breakStartsAt,
    break_ends_at: values.breakEndsAt,
  };
  const id = formData.get("id");
  if (id === null || id === "") {
    const { error } = await client.from("shifts").insert({
      ...times,
      employee_id: values.employeeId,
      unit_id: profile.unitId,
      shift_date: values.date,
    });
    if (error?.code === "23505") return failure("Já existe um turno ativo desta pessoa para a data.");
    if (error) return failure("Não foi possível cadastrar o turno. Confira se o colaborador está ativo na unidade.");

    return complete("Turno cadastrado.");
  }

  const version = getVersion(formData.get("updatedAt"));
  if (typeof id !== "string" || !uuid.test(id) || !version) return failure(concurrentChange);

  const { data, error } = await client
    .from("shifts")
    .update(times)
    .eq("id", id)
    .eq("unit_id", profile.unitId)
    .eq("employee_id", values.employeeId)
    .eq("shift_date", values.date)
    .eq("updated_at", version)
    .is("cancelled_at", null)
    .select("id")
    .maybeSingle();

  if (error) return failure("Não foi possível salvar o turno.");
  if (!data) return failure(concurrentChange);

  return complete("Turno atualizado.");
}

export async function cancelShift(unitId: string, _: ShiftActionState, formData: FormData): Promise<ShiftActionState> {
  const profile = await getProfile();
  if (profile?.role !== "rh") return failure(denied);
  if (profile.unitId !== unitId) return failure(unitChanged);

  const id = formData.get("id");
  const version = getVersion(formData.get("updatedAt"));
  if (typeof id !== "string" || !uuid.test(id) || !version) return failure(concurrentChange);

  const client = await getAuthClient();
  if (!client) return failure(denied);

  const { data, error } = await client
    .from("shifts")
    .update({ cancelled_at: new Date().toISOString() })
    .eq("id", id)
    .eq("unit_id", profile.unitId)
    .eq("updated_at", version)
    .is("cancelled_at", null)
    .select("id")
    .maybeSingle();

  if (error) return failure("Não foi possível cancelar o turno.");
  if (!data) return failure(concurrentChange);

  return complete("Turno cancelado.");
}
