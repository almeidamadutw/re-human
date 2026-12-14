import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/auth/database";
import type { Profile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import type { VacationEmployee, VacationEntry } from "./types";

type VacationPage = { entries: VacationEntry[]; employees: VacationEmployee[]; ownRecordId?: string; error?: string };
const pageLimit = 250;

async function getVacationEmployees(client: SupabaseClient<Database>, profile: Profile): Promise<VacationEmployee[] | null> {
  const employees: VacationEmployee[] = [];
  let cursor: string | undefined;
  while (true) {
    const query = client.from("employee_records").select("id, full_name")
      .eq("unit_id", profile.unitId).eq("active", true).order("id").limit(pageLimit);
    if (profile.role === "colaborador") query.eq("profile_id", profile.id);
    if (cursor) query.gt("id", cursor);
    const { data, error } = await query;
    if (error) return null;
    employees.push(...data.map(({ id, full_name }) => ({ id, name: full_name })));
    if (data.length < pageLimit) return employees.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    cursor = data[data.length - 1].id;
  }
}

async function getVacationEntries(client: SupabaseClient<Database>, profile: Profile): Promise<VacationEntry[] | null> {
  const entries: VacationEntry[] = [];
  let cursor: string | undefined;
  while (true) {
    const query = client.from("employee_vacations").select(`
      id, employee_id, start_date, end_date, status, note, created_at, created_by_name,
      decided_at, decided_by_name, decision_note, cancelled_at, cancelled_by_name, cancellation_note,
      employee:employee_records!inner(full_name, unit_id, profile_id)
    `).eq("employee.unit_id", profile.unitId).order("id").limit(pageLimit);
    if (profile.role === "colaborador") query.eq("employee.profile_id", profile.id);
    if (cursor) query.gt("id", cursor);
    const { data, error } = await query;
    if (error) return null;
    for (const row of data) {
      entries.push({
        id: row.id,
        employeeId: row.employee_id,
        employeeName: row.employee.full_name,
        startDate: row.start_date,
        endDate: row.end_date,
        status: row.status,
        note: row.note,
        createdAt: row.created_at,
        createdByName: row.created_by_name,
        decidedAt: row.decided_at,
        decidedByName: row.decided_by_name,
        decisionNote: row.decision_note,
        cancelledAt: row.cancelled_at,
        cancelledByName: row.cancelled_by_name,
        cancellationNote: row.cancellation_note,
      });
    }
    if (data.length < pageLimit) return entries;
    cursor = data[data.length - 1].id;
  }
}

export async function getVacations(profile: Profile): Promise<VacationPage> {
  const unavailable = { entries: [], employees: [], error: "Não foi possível carregar as férias. Atualize a página para tentar novamente." };
  const client = await getAuthClient();
  if (!client) return unavailable;
  const [entries, employees] = await Promise.all([getVacationEntries(client, profile), getVacationEmployees(client, profile)]);
  if (!entries || !employees) return unavailable;
  return profile.role === "rh" ? { entries, employees } : { entries, employees: [], ownRecordId: employees[0]?.id };
}
