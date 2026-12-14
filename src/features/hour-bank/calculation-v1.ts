import type { LedgerEntry } from "./ledger";

type WorkDate = { employeeId: string; date: string };

export type HourBankShift = WorkDate & {
  startsAt: string;
  endsAt: string;
  breakStartsAt: string | null;
  breakEndsAt: string | null;
};

export type HourBankPunch = WorkDate & { time: string };

export type HourBankAdjustment = {
  kind: "adicionar" | "substituir" | "remover";
  originalTime: string | null;
  newTime: string | null;
};

export type HourBankRequest = WorkDate & {
  id: string;
  type: "ajuste-ponto" | "compensacao";
  decidedAt: string;
  minutes: number | null;
  adjustment: HourBankAdjustment | null;
};

export type HourBankVacation = { employeeId: string; startDate: string; endDate: string };

export type HourBankInput = {
  month: string;
  today: string;
  shifts: readonly HourBankShift[];
  punches: readonly HourBankPunch[];
  requests: readonly HourBankRequest[];
  vacations?: readonly HourBankVacation[];
};

export type HourBankDay = WorkDate & {
  expectedMinutes: number;
  workedMinutes: number;
  approvedCompensationMinutes: number;
  compensatedMinutes: number;
  minutes: number;
  adjusted: boolean;
  vacationApproved?: true;
};

const issueMessages = {
  "missing-shift": "Sem escala para conferir a jornada.",
  "missing-punches": "Sem batidas suficientes para apurar a jornada.",
  "incomplete-punches": "Há uma batida sem o horário correspondente de entrada ou saída.",
  "missing-break": "As batidas atravessam o intervalo previsto. Confira os horários de saída e retorno.",
  "legacy-adjustment": "O ajuste aprovado ainda precisa dos dados da marcação que deve ser corrigida.",
  "conflicting-adjustment": "O ajuste aprovado aponta para uma batida que precisa ser conferida.",
  "invalid-shift": "Há horários conflitantes ou incompletos na escala deste dia.",
  "invalid-punch": "Há uma batida com horário inválido.",
  "vacation-punches": "Há batidas ou ajuste de ponto em um dia de férias aprovadas. Confira o registro.",
};

export type HourBankIssueCode = keyof typeof issueMessages;

export type HourBankIssue = WorkDate & {
  code: HourBankIssueCode;
  message: string;
  requestId?: string;
};

export type HourBankCalculation = {
  entries: LedgerEntry[];
  days: HourBankDay[];
  issues: HourBankIssue[];
};

type DaySources = WorkDate & {
  shifts: HourBankShift[];
  punches: string[];
  requests: HourBankRequest[];
};

type TimeRange = { start: number; end: number };
type ScheduledDay = { minutes: number; interval: TimeRange | null };
type DayReview = { code: HourBankIssueCode; requestId?: string };

function timeInSeconds(time: string | null) {
  if (time === null || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(time)) return null;
  const [hour, minute, second = 0] = time.split(":").map(Number);
  return (hour * 60 + minute) * 60 + second;
}

function getSchedule(shifts: readonly HourBankShift[]): ScheduledDay | null {
  if (shifts.length !== 1) return null;
  const shift = shifts[0];
  const start = timeInSeconds(shift.startsAt);
  const end = timeInSeconds(shift.endsAt);
  if (start === null || end === null || end <= start) return null;

  let interval: TimeRange | null = null;
  if (shift.breakStartsAt !== null || shift.breakEndsAt !== null) {
    const breakStart = timeInSeconds(shift.breakStartsAt);
    const breakEnd = timeInSeconds(shift.breakEndsAt);
    if (breakStart === null || breakEnd === null || breakStart <= start || breakEnd <= breakStart || breakEnd >= end) {
      return null;
    }
    interval = { start: breakStart, end: breakEnd };
  }

  const intervalSeconds = interval ? interval.end - interval.start : 0;
  const minutes = Math.floor((end - start - intervalSeconds) / 60);
  return minutes > 0 ? { minutes, interval } : null;
}

function applyAdjustment(punches: Set<number>, adjustment: HourBankAdjustment) {
  const original = timeInSeconds(adjustment.originalTime);
  const proposed = timeInSeconds(adjustment.newTime);
  switch (adjustment.kind) {
    case "adicionar":
      if (adjustment.originalTime !== null || proposed === null) return false;
      punches.add(proposed);
      return true;
    case "remover":
      return original !== null && adjustment.newTime === null && punches.delete(original);
    case "substituir":
      if (original === null || proposed === null || original === proposed) return false;
      // A later import may include a corrected mark already present in the approved adjustment.
      if (!punches.delete(original) && !punches.has(proposed)) return false;
      punches.add(proposed);
      return true;
  }
}

function compareAdjustmentOrder(first: HourBankRequest, second: HourBankRequest) {
  const millis = Date.parse(first.decidedAt) - Date.parse(second.decidedAt);
  if (millis) return millis;

  // The database serializes adjustments with microsecond precision.
  const fraction = (date: string) => Number(date.match(/\.(\d+)/)?.[1].padEnd(6, "0").slice(0, 6) ?? 0);
  return fraction(first.decidedAt) - fraction(second.decidedAt) || first.id.localeCompare(second.id);
}

function getEffectivePunches(day: DaySources): { punches: number[]; adjusted: boolean } | DayReview {
  const punches = new Set<number>();
  for (const raw of day.punches) {
    const time = timeInSeconds(raw);
    if (time === null) return { code: "invalid-punch" };
    punches.add(time);
  }

  const adjustments = day.requests.filter((request) => request.type === "ajuste-ponto").sort(compareAdjustmentOrder);
  for (const { id, adjustment } of adjustments) {
    if (!adjustment) return { code: "legacy-adjustment", requestId: id };
    if (!applyAdjustment(punches, adjustment)) return { code: "conflicting-adjustment", requestId: id };
  }

  return { punches: [...punches].sort((first, second) => first - second), adjusted: adjustments.length > 0 };
}

function getWorkedMinutes(punches: readonly number[], schedule: ScheduledDay, compensation: number): number | DayReview {
  if (punches.length === 0) {
    return compensation >= schedule.minutes ? 0 : { code: "missing-punches" };
  }
  if (punches.length % 2 !== 0) return { code: "incomplete-punches" };
  if (punches.length === 2 && schedule.interval && punches[0] <= schedule.interval.start && punches[1] >= schedule.interval.end) {
    return { code: "missing-break" };
  }

  let workedSeconds = 0;
  for (let index = 0; index < punches.length; index += 2) {
    workedSeconds += punches[index + 1] - punches[index];
  }
  return Math.floor(workedSeconds / 60);
}

function calculateDay(day: DaySources): HourBankDay | DayReview {
  if (day.shifts.length === 0) return { code: "missing-shift" };
  const schedule = getSchedule(day.shifts);
  if (!schedule) return { code: "invalid-shift" };

  const effective = getEffectivePunches(day);
  if ("code" in effective) return effective;
  const approvedCompensationMinutes = day.requests.reduce((total, request) => {
    const { minutes } = request;
    if (request.type !== "compensacao" || minutes === null || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
      return total;
    }
    return total + minutes;
  }, 0);
  const worked = getWorkedMinutes(effective.punches, schedule, approvedCompensationMinutes);
  if (typeof worked !== "number") return worked;

  const minutes = worked - schedule.minutes;
  // Separate a confirmed use of compensatory time from the remaining shortfall without debiting it twice.
  return {
    employeeId: day.employeeId,
    date: day.date,
    expectedMinutes: schedule.minutes,
    workedMinutes: worked,
    approvedCompensationMinutes,
    compensatedMinutes: Math.min(approvedCompensationMinutes, Math.max(0, -minutes)),
    minutes,
    adjusted: effective.adjusted,
  };
}

function getDayEntries(day: HourBankDay) {
  const { employeeId, date, compensatedMinutes, minutes } = day;
  const entries: LedgerEntry[] = [];
  const remaining = minutes + compensatedMinutes;
  if (remaining !== 0) {
    const label = remaining > 0 ? "Crédito de jornada" : "Débito de jornada";
    entries.push({ employeeId, date, label, minutes: remaining });
  }
  if (compensatedMinutes > 0) {
    entries.push({ employeeId, date, label: "Compensação aprovada", minutes: -compensatedMinutes });
  }
  return entries;
}

export function calculateHourBank({ month, today, shifts, punches, requests, vacations = [] }: HourBankInput): HourBankCalculation {
  const sources = new Map<string, DaySources>();
  const vacationsByEmployee = new Map<string, HourBankVacation[]>();
  for (const vacation of vacations) {
    const spans = vacationsByEmployee.get(vacation.employeeId);
    if (spans) spans.push(vacation);
    else vacationsByEmployee.set(vacation.employeeId, [vacation]);
  }

  function dayFor({ employeeId, date }: WorkDate) {
    // A shift may still receive punches on the current São Paulo date.
    if (date >= today || date.slice(0, 7) > month) return;
    const key = `${employeeId}:${date}`;
    const source = sources.get(key) ?? { employeeId, date, shifts: [], punches: [], requests: [] };
    sources.set(key, source);
    return source;
  }

  for (const shift of shifts) dayFor(shift)?.shifts.push(shift);
  for (const punch of punches) dayFor(punch)?.punches.push(punch.time);
  const seenRequests = new Set<string>();
  for (const request of requests) {
    if (seenRequests.has(request.id)) continue;
    seenRequests.add(request.id);
    dayFor(request)?.requests.push(request);
  }

  const entries: LedgerEntry[] = [];
  const days: HourBankDay[] = [];
  const issues: HourBankIssue[] = [];
  const ordered = [...sources.values()].sort((first, second) =>
    second.date.localeCompare(first.date) || first.employeeId.localeCompare(second.employeeId),
  );

  for (const day of ordered) {
    const { employeeId, date } = day;
    const duringVacation = vacationsByEmployee.get(employeeId)?.some((vacation) =>
      vacation.startDate <= date && date <= vacation.endDate,
    );
    if (duringVacation) {
      const adjustment = day.requests.find((request) => request.type === "ajuste-ponto");
      if (day.punches.length || adjustment) {
        issues.push({ employeeId, date, code: "vacation-punches", message: issueMessages["vacation-punches"], requestId: adjustment?.id });
      } else if (day.shifts.length) {
        days.push({
          employeeId, date, expectedMinutes: 0, workedMinutes: 0, approvedCompensationMinutes: 0,
          compensatedMinutes: 0, minutes: 0, adjusted: false, vacationApproved: true,
        });
      }
      continue;
    }
    const result = calculateDay(day);
    if ("code" in result) {
      issues.push({ employeeId, date, ...result, message: issueMessages[result.code] });
    } else {
      days.push(result);
      entries.push(...getDayEntries(result));
    }
  }

  return { entries, days, issues };
}
