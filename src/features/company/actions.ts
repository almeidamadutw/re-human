"use server";

import { revalidatePath } from "next/cache";
import { getProfile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import {
  maxBenefitName,
  maxCommissionReference,
  maxCompanyBenefits,
  maxCompanyCents,
  salaryPeriods,
  type CancelCompanyCommissionInput,
  type CompanyActionResult,
  type CompanyCommissionInput,
  type CompanySettingsInput,
} from "./types";

const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const month = /^20\d{2}-(0[1-9]|1[0-2])$/;
const outdated = "O registro mudou ou ficou indisponível. Confira os dados atuais antes de editar.";

function failure(message: string): CompanyActionResult {
  return { ok: false, message };
}

async function getEditorClient(unitId: string, recordId: string) {
  const profile = await getProfile();
  if (profile?.role !== "rh") return { error: "Entre com um perfil de RH ativo para editar os dados da empresa." };
  if (profile.unitId !== unitId) return { error: "A unidade ativa mudou. Reabra os dados da empresa para continuar." };
  if (!uuid.test(recordId)) return { error: "Selecione uma ficha de colaborador válida." };
  const client = await getAuthClient();
  return client ? { client } : { error: "Não foi possível acessar os dados da empresa. Tente novamente." };
}

function isVersion(value: unknown): value is string {
  return typeof value === "string" && value.length <= 64 && Number.isFinite(Date.parse(value));
}

function isMoney(value: unknown, minimum = 0): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= minimum && value <= maxCompanyCents;
}

function isOptionalMoney(value: unknown): value is number | null {
  return value === null || isMoney(value);
}

function finish(recordId: string, success: string): CompanyActionResult {
  revalidatePath(`/painel/colaboradores/${recordId}/empresa`);
  revalidatePath("/painel/meus-dados/empresa");
  return { ok: true, message: success };
}

export async function saveCompanySettings(unitId: string, recordId: string, input: CompanySettingsInput): Promise<CompanyActionResult> {
  const authorization = await getEditorClient(unitId, recordId);
  if (!authorization.client) return failure(authorization.error);
  if (!input || !isOptionalMoney(input.salaryCents) || !isOptionalMoney(input.transportCents)) {
    return failure("Confira os valores da remuneração e do vale-transporte.");
  }
  if (input.salaryCents === null ? input.salaryPeriod !== null :
    typeof input.salaryPeriod !== "string" || !Object.hasOwn(salaryPeriods, input.salaryPeriod)) {
    return failure("Informe a periodicidade da remuneração base.");
  }
  if (input.updatedAt !== null && !isVersion(input.updatedAt)) return failure("Reabra os dados da empresa para continuar a edição.");
  if (!Array.isArray(input.benefits) || input.benefits.length > maxCompanyBenefits) {
    return failure("Confira a lista de benefícios.");
  }
  const benefits = [];
  for (const benefit of input.benefits) {
    const name = typeof benefit?.name === "string" ? benefit.name.trim() : "";
    if (!name || name.length > maxBenefitName || !isOptionalMoney(benefit.amountCents)) {
      return failure("Informe um nome e, se houver, um valor válido para cada benefício.");
    }
    benefits.push({ name, amountCents: benefit.amountCents });
  }

  const { data, error } = await authorization.client.rpc("save_employee_company_details", {
    record_id: recordId,
    request_unit_id: unitId,
    expected_updated_at: input.updatedAt ?? undefined,
    salary_cents: input.salaryCents ?? undefined,
    salary_period: input.salaryPeriod ?? undefined,
    transport_cents: input.transportCents ?? undefined,
    benefits,
  });
  if (error) return failure("Não foi possível salvar a remuneração e os benefícios. Confira os dados e tente novamente.");
  if (!data) return { ok: false, refresh: true, message: outdated };
  return finish(recordId, "Remuneração e benefícios salvos.");
}

export async function saveCommission(unitId: string, recordId: string, period: string, input: CompanyCommissionInput): Promise<CompanyActionResult> {
  const authorization = await getEditorClient(unitId, recordId);
  if (!authorization.client) return failure(authorization.error);
  if (!month.test(period) || !input || typeof input.id !== "string" || !uuid.test(input.id) ||
    !isMoney(input.amountCents, 1) || (input.updatedAt !== null && !isVersion(input.updatedAt))) {
    return failure("Confira a competência e o valor da comissão.");
  }

  const reference = typeof input.reference === "string" ? input.reference.trim() : "";
  if (reference.length > maxCommissionReference) return failure("Informe uma referência de até 240 caracteres.");

  const { data, error } = await authorization.client.rpc("save_employee_commission", {
    commission_id: input.id,
    record_id: recordId,
    request_unit_id: unitId,
    request_competence: `${period}-01`,
    amount_cents: input.amountCents,
    reference: reference || undefined,
    expected_updated_at: input.updatedAt ?? undefined,
  });
  if (error) return failure("Não foi possível salvar a comissão. Confira os dados e tente novamente.");
  if (!data) return { ok: false, refresh: true, message: outdated };
  return finish(recordId, input.updatedAt ? "Comissão atualizada." : "Comissão lançada.");
}

export async function cancelCommission(unitId: string, recordId: string, period: string, input: CancelCompanyCommissionInput): Promise<CompanyActionResult> {
  const authorization = await getEditorClient(unitId, recordId);
  if (!authorization.client) return failure(authorization.error);
  if (!month.test(period) || !input || typeof input.id !== "string" || !uuid.test(input.id) || !isVersion(input.updatedAt)) {
    return failure("Selecione uma comissão válida para cancelar.");
  }

  const { data, error } = await authorization.client.rpc("cancel_employee_commission", {
    commission_id: input.id,
    record_id: recordId,
    request_unit_id: unitId,
    request_competence: `${period}-01`,
    expected_updated_at: input.updatedAt,
  });
  if (error) return failure("Não foi possível cancelar a comissão. Tente novamente.");
  if (!data) return { ok: false, refresh: true, message: outdated };
  return finish(recordId, "Comissão cancelada.");
}
