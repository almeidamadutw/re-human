import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cache } from "react";
import { embeddedHubSessionCookie, getSupabaseConfig, hasEmbeddedHubSession, nativeAuthCookieOptions } from "./config";
import type { Database } from "./database";

export async function createAuthClient(writeCookies: boolean, embedded?: boolean) {
  const config = getSupabaseConfig();

  if (!config) {
    return null;
  }

  const cookieStore = await cookies();

  return createServerClient<Database>(config.url, config.key, {
    cookieOptions: nativeAuthCookieOptions(
      embedded ?? hasEmbeddedHubSession(cookieStore.get(embeddedHubSessionCookie)?.value),
    ),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(updatedCookies) {
        // Server Components receive refreshed cookies from the proxy.
        if (writeCookies) {
          for (const { name, value, options } of updatedCookies) {
            cookieStore.set(name, value, options);
          }
        }
      },
    },
  });
}

export const getAuthClient = cache(() => createAuthClient(false));

export const isHubExclusive = cache(async () => {
  if (process.env.CEO_CLUB_HUB_SSO_ONLY === "1") return true;
  const config = getSupabaseConfig();
  if (!config) return false;
  // Read the rollout switch independently of any native authentication cookie.
  const response = await fetch(new URL("/rest/v1/rpc/hub_rehuman_requires_sso", config.url), {
    method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(4000),
    headers: { apikey: config.key, "Content-Type": "application/json" }, body: "{}",
  }).catch(() => null);
  return response?.ok === true && (await response.json().catch(() => false)) === true;
});
