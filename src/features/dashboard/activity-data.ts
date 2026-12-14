import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { occurrenceTypes } from "@/features/occurrences/types";
import { formatRequestDay, requestTypes } from "@/features/requests/types";
import type { Database } from "@/lib/auth/database";
import type { Profile, UnitOption } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import type { DashboardActivity, DashboardNotice, DashboardPendingItem, DashboardUnitPending } from "./activity";

type Client = SupabaseClient<Database>;
type ReadResult<Row> = { data: Row[] | null; error: unknown };

const pageSize = 250;
const noticeLimit = 20;
const admissionTitles = {
  solicitado: "Documento de admissão solicitado",
  enviado: "Envio de documento recebido",
  conferido: "Documento de admissão conferido",
  correcao: "Correção de documento solicitada",
};

async function readPendingRows<Row extends { id: string }>(read: (cursor: string | undefined) => PromiseLike<ReadResult<Row>>) {
  const rows: Row[] = [];
  let cursor: string | undefined;
  while (true) {
    const { data, error } = await read(cursor);
    if (error || !data) return { rows, incomplete: true };
    rows.push(...data);
    if (data.length < pageSize) return { rows, incomplete: false };
    cursor = data[data.length - 1].id;
  }
}

function vacationPeriod(start: string, end: string) {
  const starts = formatRequestDay(start);
  return start === end ? starts : `${starts} a ${formatRequestDay(end)}`;
}

async function pendingForUnit(client: Client, unit: UnitOption): Promise<DashboardUnitPending> {
  const [requests, vacations, occurrences, admission] = await Promise.all([
    readPendingRows((cursor) => {
      const query = client.from("employee_requests")
        .select("id, employee_name, request_type, request_date, created_at")
        .eq("unit_id", unit.id).eq("status", "pendente").order("id").limit(pageSize);
      return cursor ? query.gt("id", cursor) : query;
    }),
    readPendingRows((cursor) => {
      const query = client.from("employee_vacations")
        .select("id, start_date, end_date, created_at, employee:employee_records!inner(full_name, unit_id)")
        .eq("employee.unit_id", unit.id).eq("status", "pendente").order("id").limit(pageSize);
      return cursor ? query.gt("id", cursor) : query;
    }),
    readPendingRows((cursor) => {
      const query = client.from("employee_occurrences")
        .select("id, occurrence_type, occurrence_date, created_at, submitted_at, employee:employee_records!inner(full_name, unit_id)")
        .eq("employee.unit_id", unit.id).eq("status", "em_analise").order("id").limit(pageSize);
      return cursor ? query.gt("id", cursor) : query;
    }),
    readPendingRows((cursor) => {
      const query = client.from("admission_document_requests")
        .select("id, employee_id, title, updated_at, employee:employee_records!inner(full_name, unit_id, active)")
        .eq("unit_id", unit.id).eq("employee.unit_id", unit.id).eq("employee.active", true)
        .eq("status", "enviado").order("id").limit(pageSize);
      return cursor ? query.gt("id", cursor) : query;
    }),
  ]);

  const items: DashboardPendingItem[] = [
    ...requests.rows.map((row): DashboardPendingItem => ({
      id: row.id,
      module: "aprovacoes",
      title: requestTypes[row.request_type],
      detail: formatRequestDay(row.request_date),
      employeeName: row.employee_name,
      at: row.created_at,
    })),
    ...vacations.rows.map((row): DashboardPendingItem => ({
      id: row.id,
      module: "ferias",
      title: "Solicitação de férias",
      detail: vacationPeriod(row.start_date, row.end_date),
      employeeName: row.employee.full_name,
      at: row.created_at,
    })),
    ...occurrences.rows.map((row): DashboardPendingItem => ({
      id: row.id,
      module: "ocorrencias",
      title: "Justificativa de ocorrência",
      detail: `${occurrenceTypes[row.occurrence_type]} de ${formatRequestDay(row.occurrence_date)}`,
      employeeName: row.employee.full_name,
      at: row.submitted_at ?? row.created_at,
    })),
    ...admission.rows.map((row): DashboardPendingItem => ({
      id: row.id,
      module: "checklist-admissao",
      title: "Documento de admissão para conferir",
      detail: row.title,
      employeeName: row.employee.full_name,
      employeeRecordId: row.employee_id,
      at: row.updated_at,
    })),
  ];
  items.sort((first, second) => Date.parse(first.at) - Date.parse(second.at) || first.id.localeCompare(second.id));
  return { ...unit, items, incomplete: requests.incomplete || vacations.incomplete || occurrences.incomplete || admission.incomplete };
}

function vacationNotices(client: Client, profile: Profile) {
  const select = () => client.from("employee_vacations")
    .select("id, start_date, end_date, status, decided_at, decision_note, cancelled_at, cancellation_note, employee:employee_records!inner(unit_id, profile_id)")
    .eq("employee.unit_id", profile.unitId).eq("employee.profile_id", profile.id);
  return [
    select().in("status", ["aprovada", "recusada"]).order("decided_at", { ascending: false }).limit(noticeLimit),
    select().eq("status", "cancelada").order("cancelled_at", { ascending: false }).limit(noticeLimit),
  ] as const;
}

function occurrenceNotices(client: Client, profile: Profile) {
  const select = () => client.from("employee_occurrences")
    .select("id, occurrence_type, occurrence_date, status, decided_at, decision_note, cancelled_at, cancellation_note, employee:employee_records!inner(unit_id, profile_id)")
    .eq("employee.unit_id", profile.unitId).eq("employee.profile_id", profile.id);
  return [
    select().in("status", ["justificada", "nao_justificada"]).order("decided_at", { ascending: false }).limit(noticeLimit),
    select().eq("status", "cancelada").order("cancelled_at", { ascending: false }).limit(noticeLimit),
  ] as const;
}

async function noticesForEmployee(client: Client, profile: Profile): Promise<DashboardActivity> {
  const [point, vacationDecisions, vacationCancellations, occurrenceDecisions, occurrenceCancellations, admission] = await Promise.all([
    client.from("employee_requests")
      .select("id, request_type, request_date, status, decided_at, decision_note")
      .eq("unit_id", profile.unitId).eq("employee_id", profile.id).in("status", ["aprovada", "recusada"])
      .order("decided_at", { ascending: false }).limit(noticeLimit),
    ...vacationNotices(client, profile),
    ...occurrenceNotices(client, profile),
    client.from("admission_document_events")
      .select("id, request_id, kind, note, created_at, request:admission_document_requests!inner(title, unit_id, employee:employee_records!inner(profile_id))")
      .eq("request.unit_id", profile.unitId).eq("request.employee.profile_id", profile.id)
      .order("created_at", { ascending: false }).limit(noticeLimit),
  ]);
  const notices: DashboardNotice[] = [];
  for (const row of point.data ?? []) {
    if (!row.decided_at || row.status === "pendente") continue;
    const result = row.request_type === "ajuste-ponto"
      ? row.status === "aprovada" ? "aprovado" : "recusado"
      : row.status;
    notices.push({
      id: `point-${row.id}`,
      itemId: row.id,
      module: "minhas-solicitacoes",
      title: `${requestTypes[row.request_type]} ${result}`,
      detail: `Referente a ${formatRequestDay(row.request_date)}`,
      at: row.decided_at,
      note: row.decision_note,
    });
  }
  for (const row of [...(vacationDecisions.data ?? []), ...(vacationCancellations.data ?? [])]) {
    if (row.status === "pendente") continue;
    const cancelled = row.status === "cancelada";
    const at = cancelled ? row.cancelled_at : row.decided_at;
    if (!at) continue;
    notices.push({
      id: `vacation-${row.id}`,
      itemId: row.id,
      module: "minhas-ferias",
      title: row.status === "aprovada" ? "Férias aprovadas" : cancelled ? "Férias canceladas" : "Solicitação de férias recusada",
      detail: vacationPeriod(row.start_date, row.end_date),
      at,
      note: cancelled ? row.cancellation_note : row.decision_note,
    });
  }
  for (const row of [...(occurrenceDecisions.data ?? []), ...(occurrenceCancellations.data ?? [])]) {
    const cancelled = row.status === "cancelada";
    const at = cancelled ? row.cancelled_at : row.decided_at;
    if (!at) continue;
    const title = cancelled ? "Ocorrência cancelada" : row.status === "justificada" ? "Justificativa aceita" : "Justificativa não aceita";
    notices.push({
      id: `occurrence-${row.id}`,
      itemId: row.id,
      module: "minhas-ocorrencias",
      title,
      detail: `${occurrenceTypes[row.occurrence_type]} de ${formatRequestDay(row.occurrence_date)}`,
      at,
      note: cancelled ? row.cancellation_note : row.decision_note,
    });
  }
  for (const row of admission.data ?? []) {
    notices.push({
      id: `admission-${row.id}`,
      itemId: row.request_id,
      module: "minha-admissao",
      title: admissionTitles[row.kind],
      detail: row.request.title,
      at: row.created_at,
      note: row.note,
    });
  }
  notices.sort((first, second) => Date.parse(second.at) - Date.parse(first.at) || first.id.localeCompare(second.id));
  const noticesIncomplete = [point, vacationDecisions, vacationCancellations, occurrenceDecisions, occurrenceCancellations, admission]
    .some((result) => Boolean(result.error));
  return { notices: notices.slice(0, noticeLimit), noticesIncomplete };
}

export async function getDashboardActivity(profile: Profile): Promise<DashboardActivity> {
  const client = await getAuthClient();
  if (profile.role === "colaborador") {
    return client ? noticesForEmployee(client, profile) : { notices: [], noticesIncomplete: true };
  }
  const units = profile.unitOptions ?? [{ id: profile.unitId, name: profile.unitName }];
  return {
    pending: client
      ? await Promise.all(units.map((unit) => pendingForUnit(client, unit)))
      : units.map((unit) => ({ ...unit, items: [], incomplete: true })),
  };
}
