import "server-only";

import { getMonthRange } from "@/features/shifts/validation";
import type { Profile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import { calculateHourBank, type HourBankCalculation, type HourBankRequest } from "./calculation";

type HourBankPage = { calculation: HourBankCalculation; error?: never } | { calculation?: never; error: string };

export async function getHourBank(
  profile: Profile,
  month: string,
  today: string,
  selectedEmployeeId?: string,
): Promise<HourBankPage> {
  const unavailable = { error: "Não foi possível apurar o banco de horas. Atualize a página para tentar novamente." };
  const client = await getAuthClient();
  if (!client) return unavailable;

  const { end } = getMonthRange(month);
  const { data, error } = await client.rpc("get_hour_bank_inputs", {
    request_unit_id: profile.unitId,
    request_employee_id: profile.role === "colaborador" ? profile.id : selectedEmployeeId,
    source_before: today < end ? today : end,
  });
  if (error || !data) return unavailable;

  const requests: HourBankRequest[] = [];
  for (const row of data.requests) {
    if (!row.decided_at) continue;
    requests.push({
      id: row.id,
      employeeId: row.employee_id,
      date: row.request_date,
      type: row.request_type,
      decidedAt: row.adjustment_recorded_at ?? row.decided_at,
      minutes: row.requested_minutes,
      adjustment: row.adjustment_operation ? {
        kind: row.adjustment_operation,
        originalTime: row.original_punch_time,
        newTime: row.effective_punch_time,
      } : null,
    });
  }
  const calculation = calculateHourBank({
    month,
    today,
    shifts: data.shifts.map((row) => ({
      employeeId: row.employee_id,
      date: row.shift_date,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      breakStartsAt: row.break_starts_at,
      breakEndsAt: row.break_ends_at,
    })),
    punches: data.punches.map((row) => ({
      employeeId: row.employee_id,
      date: row.punch_date,
      time: row.punch_time,
    })),
    requests,
    vacations: data.vacations?.map((row) => ({ employeeId: row.employee_id, startDate: row.start_date, endDate: row.end_date })),
  });

  return { calculation };
}
