import "server-only";

import { cookies } from "next/headers";
import { authCookieOptions, embeddedAuthCookieOptions } from "./config";
import { isEmbeddedHubSession } from "./hub";

const selectedUnitCookie = "re-human-unidade";
const embeddedUnitCookie = "__Host-re-human-embed-unidade";
const unitCookie = (embedded: boolean) => embedded ? embeddedUnitCookie : selectedUnitCookie;
const unitCookieOptions = (embedded: boolean) => embedded ? embeddedAuthCookieOptions : { ...authCookieOptions, path: "/" };

export async function getSelectedRhUnit() {
  return (await cookies()).get(unitCookie(await isEmbeddedHubSession()))?.value;
}

export async function setSelectedRhUnit(unitId: string) {
  const embedded = await isEmbeddedHubSession();
  (await cookies()).set(unitCookie(embedded), unitId, unitCookieOptions(embedded));
}

export async function clearSelectedRhUnit(embedded = false) {
  (await cookies()).set(unitCookie(embedded), "", { ...unitCookieOptions(embedded), maxAge: 0 });
}
