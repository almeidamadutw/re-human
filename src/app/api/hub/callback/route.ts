import { NextResponse, type NextRequest } from "next/server";
import { exchangeHubCode, flowCookie, hubCookies, readHubFlow, sessionCookie } from "@/lib/auth/hub";
import { reHumanUrl } from "@/lib/auth/hub-config";
import { createNativeHubSession } from "@/lib/auth/hub-native";
import { clearSelectedRhUnit } from "@/lib/auth/unit-preference";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const canonical = request.headers.get("host") === reHumanUrl("/").host;
  const flow = canonical ? readHubFlow(request.cookies.get(flowCookie)?.value, searchParams.get("state"), searchParams.get("code")) : null;
  let session: Awaited<ReturnType<typeof exchangeHubCode>> = null;

  if (flow) {
    try {
      const result = await exchangeHubCode(flow.code, flow.verifier);
      if (result && await createNativeHubSession(result.identity, result.token)) {
        await clearSelectedRhUnit();
        session = result;
      }
    } catch {
      // The browser receives a generic error without credentials or provider details.
    }
  }

  const response = NextResponse.redirect(reHumanUrl(session ? "/painel" : "/acesso-hub/"), 303);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.cookies.set(flowCookie, "", { ...hubCookies, maxAge: 0 });
  if (session) {
    const expires = new Date(session.identity.expiresAt);
    response.cookies.set(sessionCookie, session.token, { ...hubCookies, expires });
  }
  return response;
}
