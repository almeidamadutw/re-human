import type { EmployeeFields } from "@/features/employees/types";
import { getShiftPeriod } from "@/features/shifts/validation";
import type { CompanySalaryPeriod } from "@/lib/auth/database";

export type SalaryPeriod = CompanySalaryPeriod;

export const salaryPeriods = {
  mensal: "Mensal",
  quinzenal: "Quinzenal",
  semanal: "Semanal",
  diaria: "Por diária",
  hora: "Por hora",
} satisfies Record<SalaryPeriod, string>;

export const maxCompanyCents = 2_147_483_647;
export const maxCompanyBenefits = 30;
export const maxBenefitName = 120;
export const maxCommissionReference = 240;

export type CompanyEmployee = EmployeeFields & { id: string; unitName: string };
export type CompanyBenefit = { name: string; amountCents: number | null };
export type CompanySettings = {
  salaryCents: number | null;
  salaryPeriod: SalaryPeriod | null;
  transportCents: number | null;
  benefits: CompanyBenefit[];
  updatedAt: string;
};

export type CommissionEntry = {
  id: string;
  amountCents: number;
  reference: string | null;
  updatedAt: string;
  cancelledAt: string | null;
};

export type CompanyData = { settings: CompanySettings | null; commissions: CommissionEntry[] };
export type CompanySettingsInput = Omit<CompanySettings, "updatedAt"> & { updatedAt: string | null };
export type CompanyCommissionInput = { id: string; amountCents: number; reference: string; updatedAt: string | null };
export type CancelCompanyCommissionInput = { id: string; updatedAt: string };
export type CompanyActionResult = { ok: boolean; message: string; refresh?: true };

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatCompanyCurrency(cents: number) {
  return currency.format(cents / 100);
}

export function getCompanyPeriod(value: string | string[] | undefined) {
  return getShiftPeriod(value).month;
}
