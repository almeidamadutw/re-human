import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getAttendanceData } from "@/features/attendance/data";
import { getEmployeeDirectory } from "@/features/employees/data";
import { getHourBank } from "@/features/hour-bank/data";
import { getMonthRange } from "@/features/shifts/validation";
import type { Database } from "@/lib/auth/database";
import type { Profile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import { buildReport, type ReportOccurrence, type ReportPage, type ReportPerson, type ReportVacation } from "./report";

type ReportScope = { unitId: string; start: string; end: string; employeeId?: string };
const pageSize = 250;

async function getReportVacations(client: SupabaseClient<Database>, scope: ReportScope) {
  const vacations: ReportVacation[] = [];
  let cursor: string | undefined;
  while (true) {
    const query = client.from("employee_vacations")
      .select("id, employee_id, start_date, end_date, status, employee:employee_records!inner(unit_id)")
      .eq("employee.unit_id", scope.unitId).lt("start_date", scope.end).gte("end_date", scope.start)
      .in("status", ["pendente", "aprovada"]).order("id").limit(pageSize);
    if (scope.employeeId) query.eq("employee_id", scope.employeeId);
    if (cursor) query.gt("id", cursor);
    const { data, error } = await query;
    if (error) return null;
    for (const row of data) {
      if (row.status !== "pendente" && row.status !== "aprovada") continue;
      vacations.push({ employeeId: row.employee_id, startDate: row.start_date, endDate: row.end_date, status: row.status });
    }
    if (data.length < pageSize) return vacations;
    cursor = data[data.length - 1].id;
  }
}

async function getReportOccurrences(client: SupabaseClient<Database>, scope: ReportScope) {
  const occurrences: ReportOccurrence[] = [];
  let cursor: string | undefined;
  while (true) {
    const query = client.from("employee_occurrences")
      .select("id, employee_id, status, employee:employee_records!inner(unit_id)")
      .eq("employee.unit_id", scope.unitId).gte("occurrence_date", scope.start).lt("occurrence_date", scope.end)
      .neq("status", "cancelada").order("id").limit(pageSize);
    if (scope.employeeId) query.eq("employee_id", scope.employeeId);
    if (cursor) query.gt("id", cursor);
    const { data, error } = await query;
    if (error) return null;
    for (const row of data) {
      if (row.status !== "cancelada") occurrences.push({ employeeId: row.employee_id, status: row.status });
    }
    if (data.length < pageSize) return occurrences;
    cursor = data[data.length - 1].id;
  }
}

export async function getReports(profile: Profile, month: string, today: string, employeeId?: string | string[]): Promise<ReportPage> {
  const unavailable = "Não foi possível carregar o relatório completo. Atualize a página para tentar novamente.";
  if (profile.role !== "rh") return { employees: [], error: unavailable };

  const [client, directory] = await Promise.all([getAuthClient(), getEmployeeDirectory(profile)]);
  if (!client || directory.error) return { employees: [], error: unavailable };
  const employees: ReportPerson[] = directory.entries.map(({ id, profileId, fullName, active, updatedAt }) => ({
    id, profileId, fullName, active, hasRecord: updatedAt !== null,
  })).sort((first, second) => first.fullName.localeCompare(second.fullName, "pt-BR"));
  const selected = employees.find((employee) => employee.id === employeeId);
  if (employeeId && !selected) return { employees, error: "Selecione um colaborador da unidade atual para consultar o relatório." };

  const people = selected ? [selected] : employees;
  if (people.length === 0) {
    return { employees, report: buildReport(month, people, { punches: [], bank: null, vacations: [], occurrences: [] }) };
  }
  const scope = { unitId: profile.unitId, ...getMonthRange(month), employeeId: selected?.id };
  const [attendance, bank, vacations, occurrences] = await Promise.all([
    selected && !selected.profileId ? { punches: [], error: undefined } : getAttendanceData(profile, month, selected?.profileId ?? undefined),
    selected && !selected.profileId ? { calculation: undefined, error: undefined } : getHourBank(profile, month, today, selected?.profileId ?? undefined),
    getReportVacations(client, scope),
    getReportOccurrences(client, scope),
  ]);
  const selectedEmployeeId = selected?.id;
  if (attendance.error || bank.error || !vacations || !occurrences) return { employees, selectedEmployeeId, error: unavailable };

  const report = buildReport(month, people, { punches: attendance.punches, bank: bank.calculation ?? null, vacations, occurrences });
  return { employees, selectedEmployeeId, report };
}
