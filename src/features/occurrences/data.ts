import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getActiveEmployeeOptions } from "@/features/employees/data";
import type { Database } from "@/lib/auth/database";
import type { Profile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import type { OccurrenceEmployee, OccurrenceEntry } from "./types";

type OccurrencePage = { entries: OccurrenceEntry[]; employees: OccurrenceEmployee[]; error?: string };

async function getOccurrenceEntries(client: SupabaseClient<Database>, profile: Profile): Promise<OccurrenceEntry[] | null> {
  const entries: OccurrenceEntry[] = [];
  const pageSize = 250;
  let cursor: string | undefined;
  while (true) {
    const query = client.from("employee_occurrences").select(`
      id, employee_id, occurrence_date, occurrence_type, minutes, note, status, created_at, created_by_name,
      justification, submitted_at, submitted_by_name, decision_note, decided_at, decided_by_name,
      cancellation_note, cancelled_at, cancelled_by_name, cancelled_from_status,
      employee:employee_records!inner(full_name, unit_id, profile_id)
    `).eq("employee.unit_id", profile.unitId).order("id").limit(pageSize);
    if (profile.role === "colaborador") query.eq("employee.profile_id", profile.id);
    if (cursor) query.gt("id", cursor);
    const { data, error } = await query;
    if (error) return null;
    for (const row of data) {
      entries.push({
        id: row.id,
        employeeId: row.employee_id,
        employeeName: row.employee.full_name,
        date: row.occurrence_date,
        type: row.occurrence_type,
        note: row.note,
        minutes: row.minutes,
        status: row.status,
        createdAt: row.created_at,
        createdByName: row.created_by_name,
        justification: row.justification,
        submittedAt: row.submitted_at,
        submittedByName: row.submitted_by_name,
        decisionNote: row.decision_note,
        decidedAt: row.decided_at,
        decidedByName: row.decided_by_name,
        cancellationNote: row.cancellation_note,
        cancelledAt: row.cancelled_at,
        cancelledByName: row.cancelled_by_name,
        cancelledFromStatus: row.cancelled_from_status,
      });
    }
    if (data.length < pageSize) {
      return entries.sort((first, second) =>
        second.date.localeCompare(first.date) || Date.parse(second.createdAt) - Date.parse(first.createdAt),
      );
    }
    cursor = data[data.length - 1].id;
  }
}

export async function getOccurrences(profile: Profile): Promise<OccurrencePage> {
  const unavailable = { entries: [], employees: [], error: "Não foi possível carregar as ocorrências. Atualize a página para tentar novamente." };
  const client = await getAuthClient();
  if (!client) return unavailable;
  const [entries, employees] = await Promise.all([
    getOccurrenceEntries(client, profile),
    profile.role === "rh" ? getActiveEmployeeOptions(client, profile) : [],
  ]);
  return entries && employees ? { entries, employees } : unavailable;
}
