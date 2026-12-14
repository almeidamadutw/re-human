import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getActiveEmployeeOptions } from "@/features/employees/data";
import type { Database } from "@/lib/auth/database";
import type { Profile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import type { DocumentEmployee, DocumentEntry } from "./types";

type DocumentsPage = { entries: DocumentEntry[]; employees: DocumentEmployee[]; error?: string };

async function getDocumentEntries(client: SupabaseClient<Database>, profile: Profile): Promise<DocumentEntry[] | null> {
  const entries: DocumentEntry[] = [];
  const pageSize = 250;
  let cursor: string | undefined;
  while (true) {
    const query = client.from("employee_documents").select(`
      id, employee_id, title, category, file_name, mime_type, size_bytes, available_at, created_by_name,
      employee:employee_records!inner(full_name, unit_id, profile_id)
    `).eq("status", "disponivel").eq("employee.unit_id", profile.unitId).order("id").limit(pageSize);
    if (profile.role === "colaborador") query.eq("employee.profile_id", profile.id);
    if (cursor) query.gt("id", cursor);
    const { data, error } = await query;
    if (error) return null;
    for (const row of data) {
      if (!row.available_at) continue;
      entries.push({
        id: row.id,
        employeeId: row.employee_id,
        employeeName: row.employee.full_name,
        title: row.title,
        category: row.category,
        fileName: row.file_name,
        mimeType: row.mime_type,
        sizeBytes: row.size_bytes,
        availableAt: row.available_at,
        createdByName: row.created_by_name,
      });
    }
    if (data.length < pageSize) {
      return entries.sort((first, second) =>
        Date.parse(second.availableAt) - Date.parse(first.availableAt) || second.id.localeCompare(first.id),
      );
    }
    cursor = data[data.length - 1].id;
  }
}

export async function getDocuments(profile: Profile): Promise<DocumentsPage> {
  const unavailable = { entries: [], employees: [], error: "Não foi possível carregar os documentos. Atualize a página para tentar novamente." };
  const client = await getAuthClient();
  if (!client) return unavailable;
  const [entries, employees] = await Promise.all([
    getDocumentEntries(client, profile),
    profile.role === "rh" ? getActiveEmployeeOptions(client, profile) : [],
  ]);
  return entries && employees ? { entries, employees } : unavailable;
}
