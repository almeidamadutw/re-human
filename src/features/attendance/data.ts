import "server-only";

import { getMonthRange } from "@/features/shifts/validation";
import type { Profile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import type { ImportedPunch } from "./import-actions";

type PunchCursor = { employee_id: string; punch_date: string; punch_time: string };

export async function getAttendanceData(
  profile: Profile,
  month: string,
  selectedEmployeeId?: string,
): Promise<{ punches: ImportedPunch[]; error?: string }> {
  const unavailable = { punches: [], error: "Não foi possível carregar as marcações de ponto. Tente atualizar a página." };
  const client = await getAuthClient();
  if (!client) return unavailable;

  const { start, end } = getMonthRange(month);
  const employeeId = profile.role === "colaborador" ? profile.id : selectedEmployeeId;
  const punches: ImportedPunch[] = [];
  let cursor: PunchCursor | undefined;

  while (true) {
    const query = client
      .from("attendance_punches")
      .select("employee_id, punch_date, punch_time")
      .eq("unit_id", profile.unitId)
      .gte("punch_date", start)
      .lt("punch_date", end)
      .order("punch_date")
      .order("punch_time")
      .order("employee_id")
      .limit(500);

    if (employeeId) query.eq("employee_id", employeeId);
    if (cursor) {
      const { punch_date: date, punch_time: time, employee_id: id } = cursor;
      query.or([
        `punch_date.gt.${date}`,
        `and(punch_date.eq.${date},punch_time.gt.${time})`,
        `and(punch_date.eq.${date},punch_time.eq.${time},employee_id.gt.${id})`,
      ].join(","));
    }

    const { data, error } = await query;
    if (error) return unavailable;
    if (data.length === 0) return { punches };

    for (const row of data) {
      punches.push({ employeeId: row.employee_id, date: row.punch_date, time: row.punch_time });
    }

    cursor = data[data.length - 1];
  }
}
