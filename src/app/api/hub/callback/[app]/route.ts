import { NextRequest } from "next/server";
import { finish, fail, validApp } from "@/lib/auth/hubServer";
export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ app: string }> },
) {
  const { app } = await ctx.params;
  if (!validApp(app)) return fail(400);
  try {
    return await finish(req, app);
  } catch {
    return fail(503);
  }
}
