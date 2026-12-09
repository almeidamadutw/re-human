import "server-only";

import { getVercelOidcTokenSync } from "@vercel/oidc";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { authCookieOptions, embeddedAuthCookieOptions, embeddedHubSessionCookie, hasEmbeddedHubSession, opaquePattern } from "./config";
import type { Role } from "./database";
import { hubUrl } from "./hub-config";

const app = "re-human";
const hubCookies = { ...authCookieOptions, path: "/" } as const;
const topLevelCookies = { flow: "re-human-hub-flow", session: "re-human-hub-session", options: hubCookies };
const embeddedCookies = { flow: "__Host-re-human-hub-embed-flow", session: embeddedHubSessionCookie, options: embeddedAuthCookieOptions };
export const uuidPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

export function hubAuthCookies(embedded: boolean) {
  return embedded ? embeddedCookies : topLevelCookies;
}

export type HubIdentity = {
  expiresAt: string;
  user: { id: string; displayName: string };
  grant: { app: typeof app; subject: string; role: Role; units: string[]; provision: { kind: "new" } | null };
};

export function hubStart() {
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const url = hubUrl("/api/hub");
  url.search = new URLSearchParams({ action: "authorize", app, state, challenge }).toString();
  return { url, flow: `${state}.${verifier}`, state, challenge };
}

export function readHubFlow(value: string | undefined, state: string | null, code: string | null) {
  const parts = value?.split(".") ?? [];
  const [expectedState, verifier] = parts;
  if (parts.length !== 2 || state !== expectedState || !opaquePattern.test(expectedState) ||
      !opaquePattern.test(verifier) || !opaquePattern.test(code ?? "")) return null;
  return { verifier, code: code! };
}

function validIdentity(value: Partial<HubIdentity> | null): value is HubIdentity {
  const user = value?.user;
  const grant = value?.grant;
  return Boolean(value && typeof value.expiresAt === "string" && Date.parse(value.expiresAt) > Date.now() &&
    user && typeof user.id === "string" && uuidPattern.test(user.id) &&
    typeof user.displayName === "string" && user.displayName.trim() && user.displayName.length <= 160 &&
    grant && grant.app === app && typeof grant.subject === "string" && uuidPattern.test(grant.subject) &&
    (grant.role === "rh" || grant.role === "colaborador") && Array.isArray(grant.units) &&
    grant.units.length >= 1 && grant.units.length <= 2 && new Set(grant.units).size === grant.units.length &&
    grant.units.every((unit) => unit === "salto" || unit === "sorocaba") &&
    (grant.role === "rh" || grant.units.length === 1) &&
    (grant.provision === null || grant.provision?.kind === "new"));
}

export async function exchangeHubCode(code: string, verifier: string) {
  const sharedKey = process.env.CEO_CLUB_HUB_APP_SECRET;
  const key = sharedKey && opaquePattern.test(sharedKey) ? sharedKey : getVercelOidcTokenSync();
  const url = hubUrl("/api/hub?action=exchange");
  const response = await fetch(url, {
    method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ app, code, verifier }),
  });

  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error("A conexão do RE-HUMAN com o Hub está indisponível.");
  const result: (Partial<HubIdentity> & { token?: string }) | null = await response.json();
  const token = result?.token;
  if (!validIdentity(result) || typeof token !== "string" || !opaquePattern.test(token)) return null;
  return { identity: result, token };
}

export async function getHubToken() {
  const cookieStore = await cookies();
  const embeddedToken = cookieStore.get(embeddedHubSessionCookie)?.value;
  if (hasEmbeddedHubSession(embeddedToken)) return embeddedToken;
  const token = cookieStore.get(topLevelCookies.session)?.value;
  return token && opaquePattern.test(token) ? token : null;
}

export async function isEmbeddedHubSession() {
  return hasEmbeddedHubSession((await cookies()).get(embeddedHubSessionCookie)?.value);
}

export async function clearHubSession(embedded = false) {
  const { session, options } = hubAuthCookies(embedded);
  (await cookies()).set(session, "", { ...options, maxAge: 0 });
}
