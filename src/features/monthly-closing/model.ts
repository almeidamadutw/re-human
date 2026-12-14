import { calculateHourBank, type HourBankRequest } from "@/features/hour-bank/calculation-v1";
import { getMonthRange } from "@/features/shifts/validation";
import type { MonthlyClosingRow, MonthlyPointRequest, MonthlyPointSnapshot } from "@/lib/auth/monthly-closing-database";

export function analyzeMonthlyPoint(snapshot: MonthlyPointSnapshot, today: string) {
  const { employeeId, month } = snapshot;
  const requests: HourBankRequest[] = [];
  for (const request of snapshot.requests) {
    if (request.status !== "aprovada" || !request.decided_at) continue;
    requests.push({
      id: request.id,
      employeeId,
      date: request.request_date,
      type: request.request_type,
      decidedAt: request.adjustment_recorded_at ?? request.decided_at,
      minutes: request.requested_minutes,
      adjustment: request.adjustment_operation ? {
        kind: request.adjustment_operation,
        originalTime: request.original_punch_time,
        newTime: request.effective_punch_time,
      } : null,
    });
  }

  const calculationInput = {
    month,
    today,
    shifts: snapshot.shifts.map((shift) => ({
      employeeId,
      date: shift.shift_date,
      startsAt: shift.starts_at,
      endsAt: shift.ends_at,
      breakStartsAt: shift.break_starts_at,
      breakEndsAt: shift.break_ends_at,
    })),
    punches: snapshot.punches.map((punch) => ({ employeeId, date: punch.punch_date, time: punch.punch_time })),
    requests,
    vacations: snapshot.vacations.map((vacation) => ({ ...vacation, employeeId })),
  };
  const calculation = calculateHourBank(calculationInput);
  const pending = snapshot.requests.filter((request) => request.status === "pendente");
  const unapplied = snapshot.requests.filter((request) => request.status === "aprovada"
    && request.request_type === "ajuste-ponto" && !request.adjustment_operation);
  const hasSources = snapshot.shifts.length + snapshot.punches.length + snapshot.requests.length + snapshot.vacations.length > 0;
  const closingAllowed = month < today.slice(0, 7) && hasSources
    && pending.length === 0 && unapplied.length === 0;
  const total = calculation.days.reduce((sum, day) => ({
    expected: sum.expected + day.expectedMinutes,
    worked: sum.worked + day.workedMinutes,
    compensation: sum.compensation + day.compensatedMinutes,
    balance: sum.balance + day.minutes,
  }), { expected: 0, worked: 0, compensation: 0, balance: 0 });
  return { calculation, pending, unapplied, hasSources, closingAllowed, total };
}

export function getMonthlyMirror(snapshot: MonthlyPointSnapshot, analysis: ReturnType<typeof analyzeMonthlyPoint>) {
  const { start, end } = getMonthRange(snapshot.month);
  const shiftByDay = new Map(snapshot.shifts.map((shift) => [shift.shift_date, shift]));
  const calculatedByDay = new Map(analysis.calculation.days.map((day) => [day.date, day]));
  const issueByDay = new Map(analysis.calculation.issues.map((issue) => [issue.date, issue.message]));
  const punchesByDay = new Map<string, string[]>();
  const requestsByDay = new Map<string, MonthlyPointRequest[]>();

  for (const punch of snapshot.punches) {
    const punches = punchesByDay.get(punch.punch_date) ?? [];
    punches.push(punch.punch_time);
    punchesByDay.set(punch.punch_date, punches);
  }
  for (const request of snapshot.requests) {
    if (request.status !== "aprovada" || request.request_type !== "ajuste-ponto" || !request.adjustment_operation) continue;
    const requests = requestsByDay.get(request.request_date) ?? [];
    requests.push(request);
    requestsByDay.set(request.request_date, requests);
  }

  const days = [];
  for (let time = Date.parse(start); time < Date.parse(end); time += 86_400_000) {
    const date = new Date(time).toISOString().slice(0, 10);
    days.push({
      date,
      shift: shiftByDay.get(date),
      punches: punchesByDay.get(date) ?? [],
      adjustments: requestsByDay.get(date) ?? [],
      bank: calculatedByDay.get(date),
      issue: issueByDay.get(date),
      vacation: snapshot.vacations.some(({ startDate, endDate }) => date >= startDate && date <= endDate),
    });
  }
  return days;
}

export type MonthlyClosingPerson = {
  id: string;
  name: string;
  status: "Fechado" | "Em aberto" | "Com pendências" | "Sem registros";
  issues: number;
  pending: number;
  vacationDays: number;
};

export type MonthlyClosingPage = {
  people: MonthlyClosingPerson[];
  employeeId?: string;
  detail?: {
    snapshot: MonthlyPointSnapshot;
    analysis: ReturnType<typeof analyzeMonthlyPoint>;
    revision?: string;
    closed?: MonthlyClosingRow;
    archived?: true;
    history: MonthlyClosingRow[];
  };
  error?: string;
};
