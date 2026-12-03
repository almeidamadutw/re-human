import { NextRequest } from "next/server";
import { begin, fail, validApp } from "@/lib/auth/hubServer";
export async function GET(req: NextRequest) {
  const app = req.nextUrl.searchParams.get("app") || "re-human";
  if (!validApp(app)) return fail(400);
  const query = new URLSearchParams();
  const view = req.nextUrl.searchParams.get("view");
  if (
    view &&
    [
      "integracoes",
      "gerenciar-acessos",
      "acessos",
      "aprovacoes",
      "chamados",
    ].includes(view)
  )
    query.set("aba", view);
  for (const name of [
    "ticket",
    "sistema",
    "unidade",
    "categoria",
    "novo",
    "usuario",
  ]) {
    const value = req.nextUrl.searchParams.get(name);
    if (value && value.length <= 100) query.set(name, value);
  }
  try {
    return begin(req, app, query.toString());
  } catch {
    return fail(503);
  }
}
