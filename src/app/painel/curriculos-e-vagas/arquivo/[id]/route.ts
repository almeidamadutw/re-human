import { recruitmentCvBucket, recruitmentIdPattern } from "@/features/recruitment/types";
import { requireProfile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
function unavailable(status: number) {
  return new Response("Não foi possível abrir este currículo.", { status, headers });
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const profile = await requireProfile();
  const { id } = await params;
  if (!recruitmentIdPattern.test(id)) return unavailable(404);
  const client = await getAuthClient();
  if (!client) return unavailable(503);
  const applications = client.from("recruitment_applications");
  const fields = "cv_object_name, cv_file_name, cv_available_at";
  const query = profile.role === "rh"
    ? applications.select(fields)
    : applications.select(`${fields}, employee:employee_records!inner(profile_id)`).eq("employee.profile_id", profile.id);
  const { data, error } = await query.eq("id", id).eq("unit_id", profile.unitId).maybeSingle();
  if (error) return unavailable(503);
  if (!data?.cv_object_name || !data.cv_file_name || !data.cv_available_at) return unavailable(404);
  const { data: download, error: signError } = await client.storage.from(recruitmentCvBucket).createSignedUrl(data.cv_object_name, 60);
  if (signError || !download) return unavailable(503);
  const url = new URL(download.signedUrl);
  url.searchParams.set("download", data.cv_file_name);
  return new Response(null, { status: 307, headers: { ...headers, Location: url.href } });
}
