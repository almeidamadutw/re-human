import "server-only";

import type { Profile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import type { Shift } from "./types";
import { getMonthRange } from "./validation";

export async function getShifts(
  profile: Profile,
  month: string,
  selectedEmployeeId?: string,
): Promise<{ shifts: Shift[]; loadError?: string }> {
  const unavailable = { shifts: [], loadError: "Não foi possível carregar a escala. Tente atualizar a página." };
  const client = await getAuthClient();

  if (!client) return unavailable;

  const { start, end } = getMonthRange(month);
  const query = client
    .from("shifts")
    .select("id, employee_id, shift_date, starts_at, ends_at, break_starts_at, break_ends_at, updated_at")
    .eq("unit_id", profile.unitId)
    .is("cancelled_at", null)
    .gte("shift_date", start)
    .lt("shift_date", end)
    .order("shift_date")
    .order("starts_at")
    .order("id");

  const employeeId = profile.role === "colaborador" ? profile.id : selectedEmployeeId;
  const scopedQuery = employeeId ? query.eq("employee_id", employeeId) : query;
  const { data, error } = await scopedQuery;
  if (error) return unavailable;

  return {
    shifts: data.map((row) => ({
      id: row.id,
      employeeId: row.employee_id,
      date: row.shift_date,
      startsAt: row.starts_at.slice(0, 5),
      endsAt: row.ends_at.slice(0, 5),
      breakStartsAt: row.break_starts_at?.slice(0, 5) ?? null,
      breakEndsAt: row.break_ends_at?.slice(0, 5) ?? null,
      updatedAt: row.updated_at,
    })),
  };
}
