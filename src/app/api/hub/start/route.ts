import { NextResponse, type NextRequest } from "next/server";
import { flowCookie, hubCookies, hubStart } from "@/lib/auth/hub";
import { reHumanUrl } from "@/lib/auth/hub-config";

export function GET(request: NextRequest) {
  const canonical = reHumanUrl("/api/hub/start");
  if (request.headers.get("host") !== canonical.host) return NextResponse.redirect(canonical, 303);
  const { url, flow } = hubStart();
  const response = NextResponse.redirect(url, 303);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.cookies.set(flowCookie, flow, { ...hubCookies, maxAge: 300 });
  return response;
}
