import { createHash, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";

const headers = { "Cache-Control": "private, no-store" };
const hash = (input: string) => createHash("sha256").update(input).digest();

export async function POST(request: NextRequest) {
  const secret = process.env.CEO_HUB_RE_HUMAN_SECRET;
  if (!process.env.CEO_HUB_ORIGIN || !secret || secret.length < 32)
    return new NextResponse(null, { status: 503, headers });
  const supplied = request.headers.get("authorization") || "";
  if (!timingSafeEqual(hash("Bearer " + secret), hash(supplied)))
    return new NextResponse(null, { status: 401, headers });
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return new NextResponse(null, { status: 415, headers });
  const data = await request.json().catch(() => null);
  const search = typeof data?.search === "string" ? data.search.trim() : "";
  if (
    data?.app !== "re-human" ||
    search.length < 2 ||
    search.length > 80 ||
    typeof data.unit !== "string" ||
    !/^[a-zA-Z0-9_-]{1,100}$/.test(data.unit)
  )
    return new NextResponse(null, { status: 400, headers });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const service =
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !service) return new NextResponse(null, { status: 503, headers });
  try {
    const admin = createClient(url, service, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: profiles, error } = await admin.rpc("hub_profile_directory", {
      p_search: search,
      p_unit: data.unit,
    });
    if (error || !Array.isArray(profiles))
      return new NextResponse(null, { status: 503, headers });
    return NextResponse.json(
      {
        profiles: profiles
          .slice(0, 35)
          .map(({ subject, name, role, units }) => ({
            subject,
            name,
            role,
            units,
          })),
      },
      { headers },
    );
  } catch {
    return new NextResponse(null, { status: 503, headers });
  }
}
