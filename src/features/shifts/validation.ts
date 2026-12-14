import type { ShiftValues } from "./types";

const monthPattern = /^20\d{2}-(0[1-9]|1[0-2])$/;
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const clinicDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function getShiftPeriod(value: string | string[] | undefined) {
  const today = clinicDate.format(new Date());
  const month = typeof value === "string" && monthPattern.test(value) ? value : today.slice(0, 7);

  return { month, today };
}

export function getMonthRange(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  const end = new Date(Date.UTC(year, monthNumber, 1)).toISOString().slice(0, 10);

  return { start: `${month}-01`, end };
}

export function isCalendarDate(value: string) {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function readText(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export function readShiftValues(formData: FormData): { values: ShiftValues } | { error: string } {
  const employeeId = readText(formData, "employeeId");
  const date = readText(formData, "date");
  const startsAt = readText(formData, "startsAt");
  const endsAt = readText(formData, "endsAt");
  const breakStartsAt = readText(formData, "breakStartsAt") || null;
  const breakEndsAt = readText(formData, "breakEndsAt") || null;

  if (!employeeId || !isCalendarDate(date) || !timePattern.test(startsAt) || !timePattern.test(endsAt)) {
    return { error: "Selecione uma pessoa, uma data válida e os horários do turno." };
  }

  if (endsAt <= startsAt) {
    return { error: "A saída precisa ser depois da entrada, no mesmo dia." };
  }

  if (breakStartsAt || breakEndsAt) {
    if (!breakStartsAt || !breakEndsAt || !timePattern.test(breakStartsAt) || !timePattern.test(breakEndsAt)) {
      return { error: "Preencha o início e o fim do intervalo ou deixe os dois em branco." };
    }
    if (breakStartsAt <= startsAt || breakEndsAt >= endsAt || breakEndsAt <= breakStartsAt) {
      return { error: "O intervalo deve ter duração positiva e ficar dentro do turno." };
    }
  }

  return { values: { employeeId, date, startsAt, endsAt, breakStartsAt, breakEndsAt } };
}
