"use server";

import { revalidatePath } from "next/cache";
import { getProfile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import { unpackPrivateDetails, validatePrivateDetails } from "./private-details";
import { employeeFieldLimits, type EmployeeActionResult, type EmployeeDetailsResult, type SaveEmployeeInput } from "./types";

const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const textFields = Object.keys(employeeFieldLimits) as Array<keyof typeof employeeFieldLimits>;

function isAdmissionDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "1900-01-01" || value > "2099-12-31") return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function failure(message: string): EmployeeActionResult {
  return { ok: false, message };
}

export async function loadEmployeeDetails(unitId: string, recordId: string): Promise<EmployeeDetailsResult> {
  const denied = { ok: false, message: "A ficha completa está disponível para o RH da unidade." } as const;
  const profile = await getProfile();
  if (profile?.role !== "rh" || unitId !== profile.unitId || typeof recordId !== "string" || !uuid.test(recordId)) return denied;

  const client = await getAuthClient();
  const unavailable = { ok: false, message: "Não foi possível carregar a ficha completa. Tente novamente." } as const;
  if (!client) return unavailable;

  const { data, error } = await client.rpc("get_employee_private_details", {
    record_id: recordId,
    request_unit_id: profile.unitId,
  });
  if (error) return unavailable;
  if (!data) return denied;
  return { ok: true, details: unpackPrivateDetails(data.details), updatedAt: data.updatedAt };
}

export async function saveEmployee(unitId: string, input: SaveEmployeeInput): Promise<EmployeeActionResult> {
  const profile = await getProfile();
  if (profile?.role !== "rh") return failure("Entre com um perfil de RH ativo para editar o cadastro.");
  if (unitId !== profile.unitId) return failure("A unidade ativa mudou. Reabra o cadastro antes de salvar.");

  if (!input || typeof input.id !== "string" || !uuid.test(input.id) || typeof input.active !== "boolean") {
    return failure("Confira os dados do cadastro.");
  }
  if (input.profileId !== null && (typeof input.profileId !== "string" || !uuid.test(input.profileId))) {
    return failure("Selecione um perfil válido para o vínculo.");
  }
  if (input.updatedAt !== null &&
    (typeof input.updatedAt !== "string" || input.updatedAt.length > 64 || !Number.isFinite(Date.parse(input.updatedAt)))) {
    return failure("Reabra o cadastro para continuar a edição.");
  }
  for (const key of textFields) {
    if (typeof input[key] !== "string" || input[key].trim().length > employeeFieldLimits[key]) {
      return failure("Confira o tamanho dos campos do cadastro.");
    }
  }
  if (!input.fullName.trim()) return failure("Informe o nome completo.");
  if (typeof input.admissionDate !== "string" || (input.admissionDate && !isAdmissionDate(input.admissionDate))) {
    return failure("Informe uma data de admissão válida.");
  }
  if (input.weeklyMinutes !== null &&
    (!Number.isInteger(input.weeklyMinutes) || input.weeklyMinutes < 1 || input.weeklyMinutes > 10080)) {
    return failure("Confira a carga horária semanal informada.");
  }
  const privateDetails = validatePrivateDetails(input.details);
  if ("error" in privateDetails) return failure(privateDetails.error);

  const client = await getAuthClient();
  const unavailable = "Não foi possível salvar o cadastro. Tente novamente.";
  if (!client) return failure(unavailable);

  const { data, error } = await client.rpc("save_employee_profile", {
    record_id: input.id,
    request_unit_id: profile.unitId,
    record_name: input.fullName.trim(),
    record_active: input.active,
    record_position: input.jobTitle.trim() || undefined,
    record_department: input.department.trim() || undefined,
    record_admission_date: input.admissionDate || undefined,
    record_employment_type: input.employmentType.trim() || undefined,
    record_supervisor: input.supervisorName.trim() || undefined,
    record_weekly_minutes: input.weeklyMinutes ?? undefined,
    record_profile_id: input.profileId ?? undefined,
    expected_updated_at: input.updatedAt ?? undefined,
    record_details: privateDetails.details,
  });

  if (error?.code === "23505") return failure("Já existe um cadastro nesta unidade com esse perfil do Hub.");
  if (error?.code === "22023") return failure("Confira os dados da ficha e se o perfil do Hub está disponível para vínculo nesta unidade.");
  if (error) return failure(unavailable);
  if (!data) return { ok: false, refresh: true, message: "O cadastro mudou ou ficou indisponível nesta unidade. Confira a versão atual antes de salvar." };

  revalidatePath("/painel/colaboradores");
  revalidatePath("/painel/meus-dados");
  return { ok: true, message: input.updatedAt ? "Cadastro atualizado." : "Cadastro salvo." };
}
