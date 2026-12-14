import type { HourBankCalculation } from "@/features/hour-bank/calculation";
import { formatMinutes, summarizeLedger, type LedgerEntry } from "@/features/hour-bank/ledger";
import type { OccurrenceStatus } from "@/features/occurrences/types";
import { getMonthRange } from "@/features/shifts/validation";
import type { VacationStatus } from "@/features/vacations/types";

export type ReportPerson = { id: string; profileId: string | null; fullName: string; active: boolean; hasRecord?: boolean };

export type ReportVacation = {
  employeeId: string;
  startDate: string;
  endDate: string;
  status: Extract<VacationStatus, "aprovada" | "pendente">;
};
export type ReportOccurrence = { employeeId: string; status: Exclude<OccurrenceStatus, "cancelada"> };

type ReportSources = {
  punches: { employeeId: string }[];
  bank: HourBankCalculation | null;
  vacations: ReportVacation[];
  occurrences: ReportOccurrence[];
};

type Metrics = {
  punches: number;
  credits: number;
  debits: number;
  compensationUsed: number;
  balance: number;
  reviewDays: number;
  vacationDays: number;
  pendingVacations: number;
  occurrences: number;
  pendingOccurrences: number;
};

type ReportRow = Metrics & { id: string; name: string; status: string; bankAvailable: boolean };

const emptyMetrics: Metrics = {
  punches: 0,
  credits: 0,
  debits: 0,
  compensationUsed: 0,
  balance: 0,
  reviewDays: 0,
  vacationDays: 0,
  pendingVacations: 0,
  occurrences: 0,
  pendingOccurrences: 0,
};

const dayMilliseconds = 24 * 60 * 60 * 1000;

export function buildReport(month: string, people: ReportPerson[], sources: ReportSources) {
  const byRecord = new Map<string, ReportRow>();
  const byProfile = new Map<string, ReportRow>();
  let activeEmployees = 0;
  for (const person of people) {
    const hasRecord = person.hasRecord !== false;
    const row = {
      id: person.id,
      name: person.fullName,
      status: hasRecord ? (person.active ? "Ativa" : "Inativa") : "Sem ficha",
      bankAvailable: false,
      ...emptyMetrics,
    };
    byRecord.set(person.id, row);
    if (person.profileId) byProfile.set(person.profileId, row);
    if (hasRecord && person.active) activeEmployees += 1;
  }

  for (const { employeeId } of sources.punches) {
    const row = byProfile.get(employeeId);
    if (row) row.punches += 1;
  }

  if (sources.bank) {
    const entriesByProfile = new Map<string, LedgerEntry[]>();
    for (const entry of sources.bank.entries) {
      const entries = entriesByProfile.get(entry.employeeId);
      if (entries) entries.push(entry);
      else entriesByProfile.set(entry.employeeId, [entry]);
    }
    for (const [id, row] of byProfile) {
      const member = { id, name: row.name, openingMinutes: 0 };
      const { credits, debits, closing } = summarizeLedger(month, [member], entriesByProfile.get(id) ?? []);
      row.credits = credits;
      row.debits = debits;
      row.balance = closing;
    }
    for (const { employeeId, date, compensatedMinutes } of sources.bank.days) {
      const row = byProfile.get(employeeId);
      if (!row) continue;
      row.bankAvailable = true;
      if (date.startsWith(month)) row.compensationUsed += compensatedMinutes;
    }
    for (const { employeeId, date } of sources.bank.issues) {
      const row = byProfile.get(employeeId);
      if (row && date.startsWith(month)) row.reviewDays += 1;
    }
  }

  const { start, end } = getMonthRange(month);
  for (const vacation of sources.vacations) {
    const row = byRecord.get(vacation.employeeId);
    if (!row || vacation.startDate >= end || vacation.endDate < start) continue;
    if (vacation.status === "pendente") row.pendingVacations += 1;
    else {
      const firstDay = Math.max(Date.parse(vacation.startDate), Date.parse(start));
      const endExclusive = Math.min(Date.parse(vacation.endDate) + dayMilliseconds, Date.parse(end));
      row.vacationDays += (endExclusive - firstDay) / dayMilliseconds;
    }
  }

  for (const occurrence of sources.occurrences) {
    const row = byRecord.get(occurrence.employeeId);
    if (!row) continue;
    row.occurrences += 1;
    if (occurrence.status === "aguardando_justificativa" || occurrence.status === "em_analise") row.pendingOccurrences += 1;
  }

  const rows = [...byRecord.values()];
  const totals: ReportRow = {
    id: "total",
    name: "Total",
    status: activeEmployees === 1 ? "1 ativa" : `${activeEmployees} ativas`,
    bankAvailable: false,
    ...emptyMetrics,
  };
  const metrics = Object.keys(emptyMetrics) as (keyof Metrics)[];
  for (const row of rows) {
    totals.bankAvailable ||= row.bankAvailable;
    for (const metric of metrics) totals[metric] += row[metric];
  }
  return { rows, totals, activeEmployees };
}

export type ReportPage = {
  employees: ReportPerson[];
  selectedEmployeeId?: string;
  report?: ReturnType<typeof buildReport>;
  error?: string;
};

export const reportHeaders = [
  "Colaborador", "Ficha atual", "Marcações importadas", "Créditos", "Débitos", "Compensação usada", "Saldo apurado",
  "Dias a conferir", "Dias de férias aprovadas", "Pedidos de férias pendentes", "Ocorrências registradas", "Ocorrências pendentes",
];

export function reportCells(row: ReportRow) {
  const time = (minutes: number) => row.bankAvailable ? formatMinutes(minutes).replace(/^\+/, "") : "—";
  return [
    row.name, row.status, String(row.punches), time(row.credits), time(row.debits), time(row.compensationUsed), time(row.balance),
    String(row.reviewDays), String(row.vacationDays), String(row.pendingVacations), String(row.occurrences), String(row.pendingOccurrences),
  ];
}

export function reportCsv(rows: readonly (readonly string[])[]) {
  return "\uFEFF" + rows.map((row) => row.map((cell) => {
    const safe = /^[\p{White_Space}\p{Cf}]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(cell) ? `'${cell}` : cell;
    return `"${safe.replaceAll('"', '""')}"`;
  }).join(";")).join("\r\n") + "\r\n";
}
