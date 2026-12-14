import { requireProfile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import { documentBucket, documentIdPattern } from "@/features/documents/types";

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
function unavailable(status: number) {
  return new Response("Não foi possível abrir este documento.", { status, headers });
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const profile = await requireProfile();
  const { id } = await params;
  if (!documentIdPattern.test(id)) return unavailable(404);
  const client = await getAuthClient();
  if (!client) return unavailable(503);
  const query = client.from("employee_documents").select("object_name, file_name, employee:employee_records!inner(unit_id, profile_id)")
    .eq("id", id).eq("status", "disponivel").eq("employee.unit_id", profile.unitId);
  if (profile.role === "colaborador") query.eq("employee.profile_id", profile.id);
  const { data, error } = await query.maybeSingle();
  if (error) return unavailable(503);
  if (!data) return unavailable(404);
  const { data: download, error: signError } = await client.storage.from(documentBucket).createSignedUrl(data.object_name, 60);
  if (signError || !download) return unavailable(503);
  const url = new URL(download.signedUrl);
  url.searchParams.set("download", data.file_name);
  return new Response(null, { status: 307, headers: { ...headers, Location: url.href } });
}
