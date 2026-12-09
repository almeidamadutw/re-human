import { NextResponse, type NextRequest } from "next/server";
import { hubAuthCookies, hubStart } from "@/lib/auth/hub";
import { reHumanUrl } from "@/lib/auth/hub-config";
import { hubFrameResponse } from "@/lib/auth/hub-frame";

export function GET(request: NextRequest) {
  const embedded = request.nextUrl.searchParams.get("embed") === "1";
  const canonical = reHumanUrl("/api/hub/start");
  if (request.headers.get("host") !== canonical.host) {
    if (embedded) canonical.searchParams.set("embed", "1");
    return NextResponse.redirect(canonical, 303);
  }

  const { url, flow, challenge, state } = hubStart();
  const response = embedded
    ? hubFrameResponse({ type: "ceo-club-hub:authorize", challenge, state })
    : NextResponse.redirect(url, 303);
  const auth = hubAuthCookies(embedded);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.cookies.set(auth.flow, flow, { ...auth.options, maxAge: 300 });
  return response;
}
