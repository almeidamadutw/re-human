import "server-only";

import { getMonthRange } from "@/features/shifts/validation";
import type { MonthlyClosingRow } from "@/lib/auth/monthly-closing-database";
import { getStaffDirectory, type Profile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import { analyzeMonthlyPoint, getMonthlyMirror, type MonthlyClosingPage, type MonthlyClosingPerson } from "./model";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Sources = { snapshot: MonthlyClosingRow["snapshot"]; revision?: string; closed?: MonthlyClosingRow };

export async function getMonthlyClosing(profile: Profile, month: string, today: string, employeeId?: string | string[]): Promise<MonthlyClosingPage> {
  const unavailable = { people: [], error: "Não foi possível carregar o fechamento. Atualize a página para tentar novamente." };
  const client = await getAuthClient();
  if (!client) return unavailable;
  const isRh = profile.role === "rh";
  const selectedId = isRh && typeof employeeId === "string" && uuidPattern.test(employeeId) ? employeeId.toLowerCase() : undefined;
  if (isRh && employeeId && !selectedId) return { people: [], error: "Selecione um colaborador da unidade atual." };
  const { start, end } = getMonthRange(month);
  const closedRows: MonthlyClosingRow[] = [];
  const pageSize = 250;
  let cursor: string | undefined;
  while (true) {
    const query = client.from("employee_point_closings").select("*").eq("unit_id", profile.unitId)
      .eq("month_start", start).order("id").limit(pageSize);
    if (!isRh) query.eq("employee_id", profile.id).is("reopened_at", null);
    else if (selectedId) query.eq("employee_id", selectedId);
    if (cursor) query.gt("id", cursor);
    const { data, error } = await query;
    if (error) return unavailable;
    closedRows.push(...data);
    if (data.length < pageSize) break;
    cursor = data[data.length - 1].id;
  }

  if (!isRh) {
    const closed = closedRows[0];
    if (!closed) return { people: [] };
    return { people: [], detail: { snapshot: closed.snapshot, analysis: analyzeMonthlyPoint(closed.snapshot, end), closed, history: [] } };
  }

  const [staff, sourceResult] = await Promise.all([
    getStaffDirectory().catch(() => null),
    client.rpc("get_monthly_point_sources", { request_unit_id: profile.unitId, request_month: start, request_employee_id: selectedId }),
  ]);
  if (!staff || sourceResult.error || !sourceResult.data) return unavailable;

  const names = new Map(staff.filter((person) => person.role === "colaborador").map((person) => [person.id, person.fullName]));
  const closureByEmployee = new Map<string, MonthlyClosingRow[]>();
  const sources = new Map<string, Sources>();
  for (const item of sourceResult.data) sources.set(item.snapshot.employeeId, item);
  for (const row of closedRows) {
    const history = closureByEmployee.get(row.employee_id) ?? [];
    history.push(row);
    closureByEmployee.set(row.employee_id, history);
    if (row.reopened_at === null) sources.set(row.employee_id, { snapshot: row.snapshot, closed: row });
    if (!names.has(row.employee_id)) names.set(row.employee_id, row.snapshot.employeeName);
  }

  let detail: MonthlyClosingPage["detail"];
  const people: MonthlyClosingPerson[] = [];
  for (const [id, name] of names) {
    const source = sources.get(id);
    const history = id === selectedId ? (closureByEmployee.get(id) ?? []).filter((row) => row.reopened_at !== null)
      .sort((first, second) => Date.parse(second.closed_at) - Date.parse(first.closed_at)) : [];
    if (!source) {
      if (history.length > 0) {
        const { snapshot } = history[0];
        detail = { snapshot, analysis: analyzeMonthlyPoint(snapshot, end), archived: true, history };
      }
      people.push({ id, name, status: "Sem registros", issues: 0, pending: 0, vacationDays: 0 });
      continue;
    }
    const { snapshot, closed, revision } = source;
    const analysis = analyzeMonthlyPoint(snapshot, closed ? end : today);
    const issues = analysis.calculation.issues.length;
    const pending = analysis.pending.length;
    const vacationDays = getMonthlyMirror(snapshot, analysis).filter((day) => day.vacation).length;
    let status: MonthlyClosingPerson["status"] = "Em aberto";
    if (closed) status = "Fechado";
    else if (issues || pending || analysis.unapplied.length) status = "Com pendências";
    else if (!analysis.hasSources) status = "Sem registros";
    people.push({ id, name: snapshot.employeeName, status, issues, pending, vacationDays });
    if (id === selectedId) detail = { snapshot, analysis, revision, closed, history };
  }
  people.sort((first, second) => first.name.localeCompare(second.name, "pt-BR"));
  if (selectedId && !detail && !names.has(selectedId)) {
    return { people, error: "Selecione um colaborador da unidade atual." };
  }
  return { people, detail, employeeId: selectedId };
}
