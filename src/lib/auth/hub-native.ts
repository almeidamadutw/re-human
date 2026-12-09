import "server-only";

import { getVercelOidcTokenSync } from "@vercel/oidc";
import { getSupabaseConfig } from "./config";
import { uuidPattern, type HubIdentity } from "./hub";
import { createAuthClient } from "./server";

async function gateway(action: "prepare" | "renew" | "revoke", body: Record<string, string>) {
  const config = getSupabaseConfig();
  if (!config) throw new Error("A conexão do RE-HUMAN com o Supabase está indisponível.");
  const url = new URL(`/functions/v1/ceo-hub-rehuman?action=${action}`, config.url);
  const response = await fetch(url, {
    method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(18000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getVercelOidcTokenSync()}`, apikey: config.key },
    body: JSON.stringify(body),
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error("Não foi possível verificar a sessão no RE-HUMAN.");
  return response.json();
}

export async function renewNativeHubSession(nativeSessionId: string, token: string) {
  if (!uuidPattern.test(nativeSessionId)) return false;
  const result = await gateway("renew", { sessionKey: nativeSessionId, token });
  return result?.ok === true;
}

export async function revokeNativeHubSession(nativeSessionId: string) {
  if (uuidPattern.test(nativeSessionId)) await gateway("revoke", { sessionKey: nativeSessionId });
}

export async function createNativeHubSession(identity: HubIdentity, token: string, embedded: boolean) {
  const client = await createAuthClient(true, embedded);
  if (!client) return false;

  const result = await gateway("prepare", { token });
  if (result?.subject !== identity.grant.subject || typeof result.access_token !== "string" || typeof result.refresh_token !== "string") return false;
  const { data, error } = await client.auth.setSession({ access_token: result.access_token, refresh_token: result.refresh_token });
  return !error && data.user?.id === identity.grant.subject;
}
