import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getActiveEmployeeOptions } from "@/features/employees/data";
import type { Database } from "@/lib/auth/database";
import type { Profile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import type { VacationBalanceEntry, VacationEmployee, VacationEntry } from "./types";

type VacationPage = { entries: VacationEntry[]; employees: VacationEmployee[]; balances: VacationBalanceEntry[]; ownRecordId?: string; error?: string };
const pageLimit = 250;

async function getVacationEntries(client: SupabaseClient<Database>, profile: Profile): Promise<VacationEntry[] | null> {
  const entries: VacationEntry[] = [];
  let cursor: string | undefined;
  while (true) {
    const query = client.from("employee_vacations").select(`
      id, employee_id, start_date, end_date, status, note, created_at, created_by_name,
      decided_at, decided_by_name, decision_note, cancelled_at, cancelled_by_name, cancellation_note,
      employee:employee_records!inner(full_name, unit_id, profile_id, department)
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
        department: profile.role === "rh" ? row.employee.department : undefined,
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

async function getBalances(client: SupabaseClient<Database>, profile: Profile): Promise<VacationBalanceEntry[] | null> {
  const balances: VacationBalanceEntry[] = [];
  let cursor: string | undefined;
  while (true) {
    const query = client.from("employee_vacation_balances").select(`
      employee_id, reference_date, opening_days, period_end, note, updated_at, updated_by_name,
      employee:employee_records!inner(unit_id, profile_id)
    `).eq("employee.unit_id", profile.unitId).order("employee_id").limit(pageLimit);
    if (profile.role === "colaborador") query.eq("employee.profile_id", profile.id);
    if (cursor) query.gt("employee_id", cursor);
    const { data, error } = await query;
    if (error) return null;
    for (const row of data) {
      balances.push({
        employeeId: row.employee_id,
        referenceDate: row.reference_date,
        openingDays: row.opening_days,
        periodEnd: row.period_end,
        note: row.note,
        updatedAt: row.updated_at,
        updatedByName: row.updated_by_name,
      });
    }
    if (data.length < pageLimit) return balances;
    cursor = data[data.length - 1].employee_id;
  }
}

export async function getVacations(profile: Profile): Promise<VacationPage> {
  const unavailable = { entries: [], employees: [], balances: [], error: "Não foi possível carregar as férias. Atualize a página para tentar novamente." };
  const client = await getAuthClient();
  if (!client) return unavailable;
  const [entries, employees, balances] = await Promise.all([
    getVacationEntries(client, profile), getActiveEmployeeOptions(client, profile), getBalances(client, profile),
  ]);
  if (!entries || !employees || !balances) return unavailable;
  return profile.role === "rh" ? { entries, employees, balances } : { entries, employees: [], balances, ownRecordId: employees[0]?.id };
}
