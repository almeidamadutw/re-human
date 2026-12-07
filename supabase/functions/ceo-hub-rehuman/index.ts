import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { createRemoteJWKSet, customFetch, decodeJwt, jwtVerify } from "npm:jose@6.1.3";

const owner = "cczone";
const ownerId = "team_VmkAxaV7wnh3QQRCAv0lmQ8m";
const project = "re-human";
const environment = "production";
const issuer = "https://oidc.vercel.com";
const audience = "https://vercel.com/" + owner;
const subject = "owner:" + owner + ":project:" + project + ":environment:" + environment;
const vercelKeys = new Map([issuer + "/" + owner, issuer].map((url) => [url, createRemoteJWKSet(new URL(url + "/.well-known/jwks"), {
  timeoutDuration: 3500,
  [customFetch]: (target, options) => fetch(target, { ...options, redirect: "error" }),
})]));
const uuidPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const opaquePattern = /^[\w-]{43}$/;
const hub = "https://cc-one-hub.vercel.app/api/hub?action=introspect";

type Identity = {
  expiresAt: string;
  user: { id: string; displayName: string };
  grant: { app: "re-human"; subject: string; role: "rh" | "colaborador"; units: string[]; provision: { kind: "new" } | null };
};

async function verifyVercelToken(token: string) {
  if (token.length > 8192 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return false;
  try {
    const { iss } = decodeJwt(token);
    const keys = iss && vercelKeys.get(iss);
    if (!iss || !keys) return false;
    const { payload } = await jwtVerify(token, keys, {
      algorithms: ["RS256"], typ: "JWT", issuer: iss, audience, subject,
      maxTokenAge: "2h", clockTolerance: 5, requiredClaims: ["iat", "nbf", "exp", "owner", "owner_id", "project", "project_id", "environment"],
    });
    return payload.aud === audience && payload.owner === owner && payload.owner_id === ownerId &&
      payload.project === project && payload.environment === environment &&
      typeof payload.project_id === "string" && /^prj_[a-zA-Z0-9]{10,64}$/.test(payload.project_id);
  } catch {
    return false;
  }
}

async function introspect(token: string, oidc: string): Promise<Identity | null> {
  const response = await fetch(hub, {
    method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + oidc },
    body: JSON.stringify({ app: "re-human", token }),
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error("Hub indisponível.");
  const identity: Identity | null = await response.json();
  const user = identity?.user;
  const grant = identity?.grant;
  if (!identity || typeof identity.expiresAt !== "string" || !(Date.parse(identity.expiresAt) > Date.now()) ||
    !user || typeof user.id !== "string" || !uuidPattern.test(user.id) ||
    typeof user.displayName !== "string" || !user.displayName.trim() || user.displayName.length > 160 ||
    !grant || grant.app !== "re-human" || typeof grant.subject !== "string" || !uuidPattern.test(grant.subject) ||
    (grant.role !== "rh" && grant.role !== "colaborador") || !Array.isArray(grant.units) ||
    grant.units.length < 1 || grant.units.length > 2 || new Set(grant.units).size !== grant.units.length ||
    !grant.units.every((unit) => unit === "salto" || unit === "sorocaba") ||
    (grant.role === "colaborador" && grant.units.length !== 1) ||
    (grant.provision !== null && grant.provision?.kind !== "new")) return null;
  return identity;
}

const authOptions = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } };
const projectUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const publicKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const admin = createClient(projectUrl, serviceKey, authOptions);

async function bindSession(identity: Identity, token: string, sessionKey: string, create: boolean) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hubKey = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const { data, error } = await admin.rpc("hub_rehuman_bind_session", {
    session_key: sessionKey, hub_key: hubKey, subject: identity.grant.subject,
    granted_role: identity.grant.role, granted_units: identity.grant.units,
    hub_expires_at: identity.expiresAt, create_binding: create,
  });
  if (error) throw error;
  return data === true;
}

async function prepareSession(identity: Identity, token: string) {
  const { grant, user } = identity;
  let authUser = (await admin.auth.admin.getUserById(grant.subject)).data.user;

  if (grant.provision?.kind === "new") {
    if (!authUser) {
      const created = await admin.auth.admin.createUser({
        id: grant.subject, email: grant.subject + "@hub-login.re-human.invalid", email_confirm: true,
        app_metadata: { ceoClubHubUserId: user.id },
      });
      // Another launch can finish creating this same reserved UUID first.
      authUser = created.data.user ?? (await admin.auth.admin.getUserById(grant.subject)).data.user;
    }
    if (authUser?.app_metadata?.ceoClubHubUserId !== user.id) return null;
    const { data, error } = await admin.rpc("hub_rehuman_create_profile", {
      subject: grant.subject, hub_user: user.id, full_name: user.displayName, granted_role: grant.role, granted_units: grant.units,
    });
    if (error) throw error;
    if (data !== true) return null;
  }
  if (authUser?.id !== grant.subject || authUser.is_anonymous || !authUser.email) return null;

  const { data: canStart, error: profileError } = await admin.rpc("hub_rehuman_can_start", {
    subject: grant.subject, granted_role: grant.role, granted_units: grant.units,
  });
  if (profileError) throw profileError;
  if (canStart !== true) return null;

  // The admin link is consumed here without sending email or asking for an app password.
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email: authUser.email });
  if (linkError || link.user?.id !== grant.subject || !link.properties?.hashed_token) return null;
  const auth = createClient(projectUrl, publicKey, authOptions).auth;
  const { data: login, error: loginError } = await auth.verifyOtp({ type: "email", token_hash: link.properties.hashed_token });
  if (loginError || !login.session) return null;

  const { data } = await auth.getClaims(login.session.access_token);
  const claims = data?.claims;
  if (!claims || claims.sub !== grant.subject || claims.is_anonymous || typeof claims.session_id !== "string" ||
    !uuidPattern.test(claims.session_id) || !await bindSession(identity, token, claims.session_id, true)) {
    await auth.signOut({ scope: "local" });
    return null;
  }

  return { subject: grant.subject, access_token: login.session.access_token, refresh_token: login.session.refresh_token };
}

function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

// Supabase's default JWT check is disabled for this function so it can verify the pinned Vercel issuer.
Deno.serve(async (request) => {
  if (request.method !== "POST") return json({ error: "Método inválido." }, 405);
  const action = new URL(request.url).searchParams.get("action");
  if (action !== "prepare" && action !== "renew" && action !== "revoke") return json({ error: "Operação inválida." }, 404);
  const auth = request.headers.get("Authorization");
  const oidc = auth?.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!await verifyVercelToken(oidc)) return json({ error: "Origem inválida." }, 401);

  try {
    const raw = await request.text();
    if (raw.length > 1024) return json({ error: "Pedido inválido." }, 400);
    const body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Pedido inválido." }, 400);
    if (action !== "prepare" && (typeof body.sessionKey !== "string" || !uuidPattern.test(body.sessionKey))) return json({ error: "Sessão inválida." }, 400);
    if (action === "revoke") {
      const { error } = await admin.rpc("hub_rehuman_revoke_session", { session_key: body.sessionKey });
      if (error) throw error;
      return json({ ok: true });
    }
    if (typeof body.token !== "string" || !opaquePattern.test(body.token)) return json({ error: "Sessão inválida." }, 400);

    const identity = await introspect(body.token, oidc);
    if (!identity) return json({ error: "Sessão inválida." }, 401);
    if (action === "prepare") {
      const session = await prepareSession(identity, body.token);
      return session ? json(session) : json({ error: "Perfil sem acesso." }, 403);
    }
    return await bindSession(identity, body.token, body.sessionKey, false)
      ? json({ ok: true }) : json({ error: "Perfil sem acesso." }, 403);
  } catch {
    return json({ error: "Não foi possível verificar a sessão no RE-HUMAN." }, 503);
  }
});
