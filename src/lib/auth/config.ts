export function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  return url && key ? { url, key } : null;
}

export const authCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
} as const;

export const embeddedHubSessionCookie = "__Host-re-human-hub-embed-session";
export const opaquePattern = /^[\w-]{43}$/;

export const embeddedAuthCookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "none",
  partitioned: true,
  path: "/",
} as const;

export function hasEmbeddedHubSession(value: string | undefined): value is string {
  return Boolean(value && opaquePattern.test(value));
}

export function nativeAuthCookieOptions(embedded: boolean) {
  return embedded
    ? { ...embeddedAuthCookieOptions, name: "__Host-re-human-native-embed" }
    : authCookieOptions;
}
