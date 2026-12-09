import { NextResponse, type NextRequest } from "next/server";
import { exchangeHubCode, hubAuthCookies, readHubFlow } from "@/lib/auth/hub";
import { reHumanUrl } from "@/lib/auth/hub-config";
import { hubFrameResponse } from "@/lib/auth/hub-frame";
import { createNativeHubSession } from "@/lib/auth/hub-native";
import { clearSelectedRhUnit } from "@/lib/auth/unit-preference";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const embedded = searchParams.get("embed") === "1";
  const auth = hubAuthCookies(embedded);
  const canonical = request.headers.get("host") === reHumanUrl("/").host;
  const flow = canonical ? readHubFlow(request.cookies.get(auth.flow)?.value, searchParams.get("state"), searchParams.get("code")) : null;
  let session: Awaited<ReturnType<typeof exchangeHubCode>> = null;

  if (flow) {
    try {
      const result = await exchangeHubCode(flow.code, flow.verifier);
      if (result && await createNativeHubSession(result.identity, result.token, embedded)) {
        await clearSelectedRhUnit(embedded);
        session = result;
      }
    } catch {
      // The browser receives a generic error without credentials or provider details.
    }
  }

  const response = embedded && !session
    ? hubFrameResponse({ type: "ceo-club-hub:unavailable" })
    : NextResponse.redirect(reHumanUrl(session ? "/painel" : "/acesso-hub/"), 303);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.cookies.set(auth.flow, "", { ...auth.options, maxAge: 0 });
  if (session) {
    const expires = new Date(session.identity.expiresAt);
    response.cookies.set(auth.session, session.token, { ...auth.options, expires });
  }
  return response;
}
