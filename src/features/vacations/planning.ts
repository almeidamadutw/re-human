import type { VacationBalanceEntry, VacationEntry } from "./types";

const dayMs = 86_400_000;
const epochDay = (date: string) => Date.parse(date) / dayMs;

type Range = { start: number; end: number };

function mergeRanges(ranges: Range[]) {
  const merged: Range[] = [];
  for (const range of ranges.sort((first, second) => first.start - second.start)) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end + 1) last.end = Math.max(last.end, range.end);
    else merged.push(range);
  }
  return merged;
}

export function calculateVacationBalance(balance: VacationBalanceEntry, entries: VacationEntry[], today: string) {
  const reference = epochDay(balance.referenceDate);
  const end = balance.periodEnd ? epochDay(balance.periodEnd) : Infinity;
  const todayDay = epochDay(today);
  const dates = entries
    .filter((entry) => entry.employeeId === balance.employeeId && entry.status === "aprovada")
    .map((entry) => ({ start: Math.max(reference, epochDay(entry.startDate)), end: Math.min(end, epochDay(entry.endDate)) }))
    .filter((entry) => entry.start <= entry.end);

  let usedDays = 0;
  let scheduledDays = 0;
  for (const range of mergeRanges(dates)) {
    usedDays += Math.max(0, Math.min(range.end, todayDay) - range.start + 1);
    scheduledDays += Math.max(0, range.end - Math.max(range.start, todayDay + 1) + 1);
  }
  return { usedDays, scheduledDays, availableDays: balance.openingDays - usedDays - scheduledDays };
}

export function vacationMonthDays(month: string) {
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) return { offset: 0, days: [] };
  const first = new Date(`${month}-01T00:00:00Z`);
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const offset = (first.getUTCDay() + 6) % 7;
  return { offset, days: Array.from({ length: last.getUTCDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`) };
}

export function sectorKey(department?: string | null) {
  return department?.trim().toLocaleLowerCase("pt-BR") ?? "";
}
