import { NextRequest, NextResponse } from "next/server";
import { applyAccount, BridgeFailure, getAdmin, listAccounts } from "@/lib/central-support/accounts";
import { maxRequestBytes, parseRequest, validSignature } from "@/lib/central-support/protocol";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function response(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const secret = process.env.CENTRAL_SUPPORT_BRIDGE_SECRET;
  if (!secret || secret.length < 32) return response({ error: "Administração do RE-HUMAN indisponível." }, 503);
  if (Number(request.headers.get("content-length")) > maxRequestBytes) return response({ error: "Solicitação grande demais." }, 413);

  const reader = request.body?.getReader();
  if (!reader) return response({ error: "Solicitação vazia." }, 400);
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxRequestBytes) {
        await reader.cancel();
        return response({ error: "Solicitação grande demais." }, 413);
      }
      chunks.push(value);
    }
  } catch {
    return response({ error: "Não foi possível ler a solicitação." }, 400);
  }
  const body = Buffer.concat(chunks, total);
  if (!validSignature(secret, request.headers.get("x-ceo-support-timestamp"), request.headers.get("x-ceo-support-signature"), body)) {
    return response({ error: "Solicitação não autorizada." }, 401);
  }

  let payload;
  try {
    payload = parseRequest(JSON.parse(new TextDecoder().decode(body)));
  } catch {
    return response({ error: "Solicitação inválida." }, 400);
  }
  if (!payload) return response({ error: "Solicitação inválida." }, 400);
  if (payload.action === "integrations.list") return response({ ok: true, capabilities: [], integrations: [] });

  try {
    const admin = getAdmin();
    if (payload.action === "accounts.list") return response(await listAccounts(admin, payload.unit));
    if ("operationId" in payload) return response({ ok: true, data: await applyAccount(admin, payload) });
    return response({ error: "Operação indisponível." }, 400);
  } catch (error) {
    const failure = error instanceof BridgeFailure ? error : new BridgeFailure("Não foi possível concluir a operação.");
    return response({ error: failure.message }, failure.status);
  }
}
