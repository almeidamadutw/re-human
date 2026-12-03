import "server-only";

import { createServerClient } from "@supabase/ssr";
import { activeSession, hubOrigin, sessionCookie, userClient } from "./hubServer";
import { cookies } from "next/headers";
import { cache } from "react";
import { authCookieOptions, getSupabaseConfig } from "./config";
import type { Database } from "./database";

export const getHubSession = cache(async () => {
  if (!hubOrigin()) return null;
  const store = await cookies();
  return activeSession("re-human",store.get(sessionCookie("re-human"))?.value);
});

export async function createAuthClient(writeCookies: boolean) {
  if (hubOrigin()) {
    const session = await getHubSession();
    return session ? userClient(session.native) : null;
  }
  const config = getSupabaseConfig();

  if (!config) {
    return null;
  }

  const cookieStore = await cookies();

  return createServerClient<Database>(config.url, config.key, {
    cookieOptions: authCookieOptions,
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
