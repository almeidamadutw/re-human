import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/lib/auth/config";

// The signed token authorizes one object. Hub session cookies stay on the application server.
export async function uploadPrivateFile(bucket: string, path: string, token: string, file: File, mimeType: string) {
  const config = getSupabaseConfig();
  if (!config) return false;
  try {
    const client = createClient(config.url, config.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const payload = file.type === mimeType ? file : file.slice(0, file.size, mimeType);
    const { error } = await client.storage.from(bucket).uploadToSignedUrl(path, token, payload, {
      contentType: mimeType, cacheControl: "0",
    });
    return !error;
  } catch {
    // The caller still checks whether Storage received the file before requesting a retry.
    return false;
  }
}
