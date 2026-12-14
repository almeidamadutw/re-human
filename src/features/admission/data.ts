import "server-only";

import { getActiveEmployeeOptions } from "@/features/employees/data";
import type { Profile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import type { AdmissionCheck, AdmissionDocumentRequest, AdmissionEmployee, AdmissionEvent } from "./types";

type AdmissionView = {
  employeeOptions: AdmissionEmployee[];
  selectedEmployee?: AdmissionEmployee;
  checks: AdmissionCheck[];
  requests: AdmissionDocumentRequest[];
  error?: string;
};

const readinessItems = [
  ["pessoal", "identity", "Data de nascimento"],
  ["pessoal", "cpf", "CPF"],
  ["pessoal", "contact", "Telefone ou e-mail"],
  ["pessoal", "address", "Endereço"],
  ["profissional", "role", "Cargo"],
  ["profissional", "department", "Setor"],
  ["profissional", "admission", "Data de admissão"],
  ["profissional", "employment", "Tipo de vínculo"],
  ["profissional", "workload", "Jornada semanal"],
  ["profissional", "access", "Perfil ativo vinculado"],
  ["pagamento", "salary", "Salário e periodicidade"],
  ["pagamento", "pix", "Dados do Pix"],
] as const;

const pageSize = 250;

async function readPages<T extends { id: string }>(
  load: (cursor?: string) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[] | null> {
  const rows: T[] = [];
  let cursor: string | undefined;
  while (true) {
    const { data, error } = await load(cursor);
    if (error || !data) return null;
    rows.push(...data);
    if (data.length < pageSize) return rows;
    cursor = data[data.length - 1].id;
  }
}

export async function getAdmission(profile: Profile, selectedId?: string): Promise<AdmissionView> {
  const empty = { employeeOptions: [], checks: [], requests: [] };
  const error = "Não foi possível carregar o checklist. Atualize a página para tentar novamente.";
  const client = await getAuthClient();
  if (!client) return { ...empty, error };
  const employeeOptions = await getActiveEmployeeOptions(client, profile);
  if (!employeeOptions) return { ...empty, error };

  const selectedEmployee = profile.role === "rh"
    ? employeeOptions.find((employee) => employee.id === selectedId)
    : employeeOptions[0];
  if (!selectedEmployee) return { ...empty, employeeOptions };
  const employeeId = selectedEmployee.id;
  const unitId = profile.unitId;
  const [requests, events, readiness] = await Promise.all([
    readPages((cursor) => {
      const query = client.from("admission_document_requests")
        .select("id, title, note, status, created_at, updated_at")
        .eq("employee_id", employeeId).eq("unit_id", unitId).order("id").limit(pageSize);
      return cursor ? query.gt("id", cursor) : query;
    }),
    readPages((cursor) => {
      const query = client.from("admission_document_events")
        .select(`id, request_id, kind, actor_name, note, created_at, upload_id,
          request:admission_document_requests!inner(employee_id, unit_id),
          file:admission_document_uploads!admission_document_events_request_id_upload_id_fkey(file_name)`)
        .eq("request.employee_id", employeeId).eq("request.unit_id", unitId).order("id").limit(pageSize);
      return cursor ? query.gt("id", cursor) : query;
    }),
    profile.role === "rh"
      ? client.rpc("get_admission_readiness", { record_id: employeeId, request_unit_id: unitId })
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (!requests || !events || readiness.error || (profile.role === "rh" && !readiness.data)) {
    return { ...empty, employeeOptions, selectedEmployee, error };
  }
  const historyByRequest = new Map<string, AdmissionEvent[]>();
  for (const row of events) {
    const history = historyByRequest.get(row.request_id) ?? [];
    history.push({
      id: row.id, kind: row.kind, createdAt: row.created_at, actorName: row.actor_name, note: row.note,
      fileId: row.file ? row.upload_id : null, fileName: row.file?.file_name ?? null,
    });
    historyByRequest.set(row.request_id, history);
  }

  return {
    employeeOptions, selectedEmployee,
    checks: readiness.data ? readinessItems.map(([section, key, label]) => ({
      section, label, complete: readiness.data?.[key] === true,
    })) : [],
    requests: requests.map((row) => ({
      id: row.id, title: row.title, note: row.note, status: row.status, createdAt: row.created_at, updatedAt: row.updated_at,
      history: (historyByRequest.get(row.id) ?? []).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)),
    })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id)),
  };
}
