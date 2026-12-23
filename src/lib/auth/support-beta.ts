import "server-only";
import { getVercelOidcTokenSync } from "@vercel/oidc";
import { notFound } from "next/navigation";
import { cache } from "react";
import { allowsSupportBeta } from "./beta-access";
import { opaquePattern } from "./config";
import { getHubToken } from "./hub";
import { hubUrl } from "./hub-config";
import { requireProfile } from "./profile";
import { isHubExclusive } from "./server";

// No change to the linked native role or to its permitted units.
export const hasSupportBeta = cache(async (subject: string) => {
  const token = await getHubToken();
  if (!token) return false;
  try {
    const shared = process.env.CEO_CLUB_HUB_APP_SECRET;
    const key = shared && opaquePattern.test(shared) ? shared : getVercelOidcTokenSync();
    const response = await fetch(hubUrl("/api/hub?action=introspect"), {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({ app: "re-human", token }),
    });
    return response.ok && allowsSupportBeta(await response.json(), subject);
  } catch {
    return false;
  }
});

export async function authorizeDemo() {
  // Keep the existing guest demo on standalone installations.
  if (!(await getHubToken()) && !(await isHubExclusive())) return false;
  const profile = await requireProfile();
  if (!await hasSupportBeta(profile.id)) notFound();
  return true;
}
