import "server-only";

import type { Profile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import type { CompanyData, CompanyEmployee } from "./types";

type CompanyPage = { employee: CompanyEmployee; data: CompanyData; error?: string };
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

export async function getCompanyData(profile: Profile, period: string, recordId?: string): Promise<CompanyPage | null> {
  const isRH = profile.role === "rh";
  const client = await getAuthClient();
  if (!client) return null;

  const query = client.from("employee_records")
    .select("id, full_name, job_title, department, admission_date, employment_type, supervisor_name, weekly_minutes, active")
    .eq("unit_id", profile.unitId);
  if (isRH) {
    if (!recordId || !uuid.test(recordId)) return null;
    query.eq("id", recordId);
  } else {
    query.eq("profile_id", profile.id);
  }

  const { data: row, error: recordError } = await query.maybeSingle();
  if (recordError || !row) return null;

  const employee: CompanyEmployee = {
    id: row.id,
    fullName: row.full_name,
    unitName: profile.unitName,
    jobTitle: row.job_title ?? "",
    department: row.department ?? "",
    admissionDate: row.admission_date ?? "",
    employmentType: row.employment_type ?? "",
    supervisorName: row.supervisor_name ?? "",
    weeklyMinutes: row.weekly_minutes,
    active: row.active,
  };
  const { data, error } = await client.rpc("get_employee_company_data", {
    record_id: employee.id,
    request_unit_id: profile.unitId,
    request_competence: `${period}-01`,
  });
  if (error) {
    return {
      employee,
      data: { settings: null, commissions: [] },
      error: "Não foi possível carregar os dados da empresa. Atualize a página para tentar novamente.",
    };
  }
  return data ? { employee, data } : null;
}
