import "server-only";

import type { Profile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import type { RequestRecord } from "./types";

type RequestPage = { requests: RequestRecord[]; error?: string };

export async function getRequests(profile: Profile): Promise<RequestPage> {
  const unavailable = { requests: [], error: "Não foi possível carregar as solicitações. Atualize a página para tentar novamente." };
  const client = await getAuthClient();
  if (!client) return unavailable;

  const requests: RequestRecord[] = [];
  const pageSize = 250;
  let cursor: { id: string; created_at: string } | undefined;

  while (true) {
    const query = client
      .from("employee_requests")
      .select(`
        id, employee_id, employee_name, request_type, request_date, reason, requested_minutes, requested_time,
        status, created_at, decided_at, decided_by_name, decision_note, adjustment_operation, original_punch_time,
        effective_punch_time, adjustment_recorded_at, adjustment_recorded_by_name
      `)
      .eq("unit_id", profile.unitId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(pageSize);

    if (profile.role === "colaborador") query.eq("employee_id", profile.id);
    if (cursor) {
      query.or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`);
    }

    const { data, error } = await query;
    if (error) return unavailable;

    for (const row of data) {
      requests.push({
        id: row.id,
        employeeId: row.employee_id,
        employeeName: row.employee_name,
        type: row.request_type,
        date: row.request_date,
        reason: row.reason,
        minutes: row.requested_minutes,
        time: row.requested_time,
        createdAt: row.created_at,
        decision: row.status !== "pendente" && row.decided_at && row.decided_by_name ? {
          result: row.status,
          date: row.decided_at,
          note: row.decision_note ?? "",
          reviewerName: row.decided_by_name,
        } : undefined,
        adjustment: row.adjustment_operation && row.adjustment_recorded_at && row.adjustment_recorded_by_name ? {
          operation: row.adjustment_operation,
          originalTime: row.original_punch_time,
          effectiveTime: row.effective_punch_time,
          recordedAt: row.adjustment_recorded_at,
          recordedByName: row.adjustment_recorded_by_name,
        } : undefined,
      });
    }

    if (data.length < pageSize) return { requests };
    cursor = data[data.length - 1];
  }
}
