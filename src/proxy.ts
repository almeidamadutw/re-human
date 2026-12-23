import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { embeddedHubSessionCookie, getSupabaseConfig, hasEmbeddedHubSession, nativeAuthCookieOptions } from "@/lib/auth/config";
import type { Database } from "@/lib/auth/database";

export async function proxy(request: NextRequest) {
  const config = getSupabaseConfig();
  let response = NextResponse.next({ request });

  if (config) {
    const client = createServerClient<Database>(config.url, config.key, {
      cookieOptions: nativeAuthCookieOptions(hasEmbeddedHubSession(request.cookies.get(embeddedHubSessionCookie)?.value)),
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(updatedCookies, headers) {
          for (const { name, value } of updatedCookies) {
            request.cookies.set(name, value);
          }

          const nextResponse = NextResponse.next({ request });

          for (const cookie of response.cookies.getAll()) {
            nextResponse.cookies.set(cookie);
          }

          for (const { name, value, options } of updatedCookies) {
            nextResponse.cookies.set(name, value, options);
          }

          for (const [name, value] of Object.entries(headers ?? {})) {
            nextResponse.headers.set(name, value);
          }

          response = nextResponse;
        },
      },
    });

    await client.auth.getClaims();
  }

  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/entrar", "/painel/:path*", "/demo/:path*"],
};
