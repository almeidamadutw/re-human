import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getActiveEmployeeOptions } from "@/features/employees/data";
import type { Database } from "@/lib/auth/database";
import type { Profile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import type { ApplicationEntry, VacancyEntry } from "./types";

type RecruitmentPage = { vacancies: VacancyEntry[]; applications: ApplicationEntry[]; canApply: boolean; error?: string };

const pageSize = 250;
const applicationFields = `
  id, vacancy_id, employee_id, name, email, phone, note, status,
  cv_file_name, cv_mime_type, cv_size_bytes, cv_available_at, created_at, created_by_name, updated_at,
  vacancy:recruitment_vacancies!inner(title)
`;

function newest(first: { id: string; createdAt: string }, second: { id: string; createdAt: string }) {
  return Date.parse(second.createdAt) - Date.parse(first.createdAt) || second.id.localeCompare(first.id);
}

async function getVacancies(client: SupabaseClient<Database>, profile: Profile): Promise<VacancyEntry[] | null> {
  const entries: VacancyEntry[] = [];
  let cursor: string | undefined;
  while (true) {
    const query = client.from("recruitment_vacancies")
      .select("id, title, description, status, created_at, created_by_name, updated_at, closed_at")
      .eq("unit_id", profile.unitId).order("id").limit(pageSize);
    if (cursor) query.gt("id", cursor);
    const { data, error } = await query;
    if (error) return null;
    for (const row of data) {
      entries.push({
        id: row.id,
        title: row.title,
        description: row.description,
        status: row.status,
        createdAt: row.created_at,
        createdByName: row.created_by_name,
        updatedAt: row.updated_at,
        closedAt: row.closed_at,
      });
    }
    if (data.length < pageSize) return entries.sort(newest);
    cursor = data[data.length - 1].id;
  }
}

async function getApplications(client: SupabaseClient<Database>, profile: Profile): Promise<ApplicationEntry[] | null> {
  const entries: ApplicationEntry[] = [];
  let cursor: string | undefined;
  while (true) {
    const applications = client.from("recruitment_applications");
    const query = profile.role === "rh"
      ? applications.select(applicationFields)
      : applications.select(`${applicationFields}, employee:employee_records!inner(profile_id)`).eq("employee.profile_id", profile.id);
    query.eq("unit_id", profile.unitId).order("id").limit(pageSize);
    if (cursor) query.gt("id", cursor);
    const { data, error } = await query;
    if (error) return null;
    for (const row of data) {
      entries.push({
        id: row.id,
        vacancyId: row.vacancy_id,
        vacancyTitle: row.vacancy.title,
        employeeId: row.employee_id,
        name: row.name,
        email: row.email,
        phone: row.phone,
        note: row.note,
        status: row.status,
        cvFileName: row.cv_file_name,
        cvMimeType: row.cv_mime_type,
        cvSizeBytes: row.cv_size_bytes,
        cvAvailableAt: row.cv_available_at,
        createdAt: row.created_at,
        createdByName: row.created_by_name,
        updatedAt: row.updated_at,
      });
    }
    if (data.length < pageSize) return entries.sort(newest);
    cursor = data[data.length - 1].id;
  }
}

export async function getRecruitment(profile: Profile): Promise<RecruitmentPage> {
  const unavailable = { vacancies: [], applications: [], canApply: false, error: "Não foi possível carregar as vagas e candidaturas. Atualize a página para tentar novamente." };
  const client = await getAuthClient();
  if (!client) return unavailable;
  const [vacancies, applications, ownRecords] = await Promise.all([
    getVacancies(client, profile), getApplications(client, profile),
    profile.role === "colaborador" ? getActiveEmployeeOptions(client, profile) : [],
  ]);
  return vacancies && applications && ownRecords
    ? { vacancies, applications, canApply: profile.role === "rh" || ownRecords.length > 0 }
    : unavailable;
}
