import { admissionBucket, admissionIdPattern } from "@/features/admission/types";
import { requireProfile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";

const privateHeaders = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

function unavailable(status: number) {
  return new Response("Não foi possível abrir este documento.", { status, headers: privateHeaders });
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const profile = await requireProfile();
  const { id } = await params;
  if (!admissionIdPattern.test(id)) return unavailable(404);
  const client = await getAuthClient();
  if (!client) return unavailable(503);

  const query = client.from("admission_document_uploads")
    .select("object_name, file_name, request_id, request:admission_document_requests!inner(unit_id, employee:employee_records!inner(profile_id))")
    .eq("id", id).not("available_at", "is", null).eq("request.unit_id", profile.unitId);
  if (profile.role === "colaborador") query.eq("request.employee.profile_id", profile.id);
  const { data, error } = await query.maybeSingle();
  if (error) return unavailable(503);
  if (!data) return unavailable(404);

  const { data: submission, error: historyError } = await client.from("admission_document_events").select("id")
    .eq("request_id", data.request_id).eq("upload_id", id).eq("kind", "enviado").maybeSingle();
  if (historyError) return unavailable(503);
  if (!submission) return unavailable(404);

  const { data: download, error: signError } = await client.storage.from(admissionBucket).createSignedUrl(data.object_name, 60);
  if (signError || !download) return unavailable(503);
  const url = new URL(download.signedUrl);
  url.searchParams.set("download", data.file_name);
  return new Response(null, { status: 307, headers: { ...privateHeaders, Location: url.href } });
}
