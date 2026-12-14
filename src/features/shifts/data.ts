import "server-only";

import type { Database } from "@/lib/auth/database";
import type { Profile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import type { Shift } from "./types";
import { getMonthRange } from "./validation";

const shiftsPageSize = 500;
type ShiftListRow = Pick<Database["public"]["Tables"]["shifts"]["Row"],
  "id" | "employee_id" | "shift_date" | "starts_at" | "ends_at" | "break_starts_at" | "break_ends_at" | "updated_at">;

export async function getShifts(
  profile: Profile,
  month: string,
  selectedEmployeeId?: string,
): Promise<{ shifts: Shift[]; loadError?: string }> {
  const unavailable = { shifts: [], loadError: "Não foi possível carregar a escala. Tente atualizar a página." };
  const client = await getAuthClient();

  if (!client) return unavailable;

  const { start, end } = getMonthRange(month);
  const employeeId = profile.role === "colaborador" ? profile.id : selectedEmployeeId;
  const rows: ShiftListRow[] = [];
  let cursor: { shift_date: string; id: string } | undefined;

  for (;;) {
    const query = client
      .from("shifts")
      .select("id, employee_id, shift_date, starts_at, ends_at, break_starts_at, break_ends_at, updated_at")
      .eq("unit_id", profile.unitId)
      .is("cancelled_at", null)
      .gte("shift_date", start)
      .lt("shift_date", end)
      .order("shift_date")
      .order("id")
      .limit(shiftsPageSize);
    if (employeeId) query.eq("employee_id", employeeId);
    if (cursor) {
      query.or(`shift_date.gt.${cursor.shift_date},and(shift_date.eq.${cursor.shift_date},id.gt.${cursor.id})`);
    }

    const { data, error } = await query;
    if (error) return unavailable;

    rows.push(...data);
    if (data.length < shiftsPageSize) break;
    cursor = data[data.length - 1];
  }

  rows.sort((first, second) => first.shift_date.localeCompare(second.shift_date) ||
    first.starts_at.localeCompare(second.starts_at) || first.id.localeCompare(second.id));
  return {
    shifts: rows.map((row) => ({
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
