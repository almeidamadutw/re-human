import "server-only";

import { cookies } from "next/headers";
import { authCookieOptions } from "./config";

const selectedUnitCookie = "re-human-unidade";

export async function getSelectedRhUnit() {
  return (await cookies()).get(selectedUnitCookie)?.value;
}

export async function setSelectedRhUnit(unitId: string) {
  (await cookies()).set(selectedUnitCookie, unitId, { ...authCookieOptions, path: "/" });
}

export async function clearSelectedRhUnit() {
  (await cookies()).delete(selectedUnitCookie);
}
