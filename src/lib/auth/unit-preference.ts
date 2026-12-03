import "server-only";

import { cookies } from "next/headers";
import { cookieOptions, hubOrigin } from "./hubServer";
import { authCookieOptions } from "./config";

const selectedUnitCookie = "re-human-unidade";

export async function getSelectedRhUnit() {
  return (await cookies()).get(selectedUnitCookie)?.value;
}

export async function setSelectedRhUnit(unitId: string) {
  (await cookies()).set(
    selectedUnitCookie,
    unitId,
    hubOrigin() ? cookieOptions : { ...authCookieOptions, path: "/" },
  );
}

export async function clearSelectedRhUnit() {
  const store = await cookies();
  if (hubOrigin())
    store.set(selectedUnitCookie, "", { ...cookieOptions, maxAge: 0 });
  else store.delete(selectedUnitCookie);
}
