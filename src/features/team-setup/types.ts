export type TeamPerson = {
  recordId: string | null;
  profileId: string | null;
  profileActive: boolean;
  name: string;
  department: string | null;
  needsLinkReview: boolean;
  openingDays: number | null;
  referenceDate: string | null;
  shiftDays: number;
};

export type SetupChange = {
  source: "record" | "profile" | "new";
  recordId: string;
  profileId: string | null;
  name: string;
  openingDays: number | null;
};

export type SetupBatch = { changes: SetupChange[]; referenceDate: string | null };
export type SetupResult = { ok: true; created: number; balances: number }
  | { ok: false; message: string; row?: number; refresh?: boolean };

export const setupBatchLimit = 100;
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

export function setupNameKey(name: string) {
  return name.trim().replace(/\s+/g, " ").normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
}

export function validateNewNames(names: string[], existing: readonly string[]) {
  const known = new Set(existing.map(setupNameKey));
  for (const name of names) {
    if (!name.trim() || name.length > 160 || /[\x00-\x1f\x7f]/.test(name)) {
      return "Use uma coluna com um nome completo por linha, de até 160 caracteres.";
    }
    const key = setupNameKey(name);
    if (known.has(key)) return `O nome “${name}” já consta na lista. Confira a ficha ou o acesso em Colaboradores antes de prosseguir.`;
    known.add(key);
  }
}

export function validSetupBatch(batch: SetupBatch) {
  if (!batch || !Array.isArray(batch.changes) || !batch.changes.length || batch.changes.length > setupBatchLimit) return false;
  const date = batch.referenceDate;
  if (date !== null) {
    if (typeof date !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(date)) return false;
    const parsed = new Date(date + "T00:00:00Z");
    if (!Number.isFinite(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date) return false;
  }
  const ids = new Set<string>();
  for (const row of batch.changes) {
    if (!row || (row.source !== "record" && row.source !== "profile" && row.source !== "new") ||
      typeof row.recordId !== "string" || !uuid.test(row.recordId) || ids.has(row.recordId.toLowerCase()) ||
      typeof row.name !== "string" || !row.name.trim() || row.name.trim() !== row.name ||
      row.name.length > 160 || /[\x00-\x1f\x7f]/.test(row.name)) return false;
    if (row.source === "profile" ? typeof row.profileId !== "string" || !uuid.test(row.profileId) : row.profileId !== null) return false;
    if (row.openingDays === null) {
      if (row.source === "record") return false;
    } else if (date === null || !Number.isInteger(row.openingDays) || row.openingDays < 0 || row.openingDays > 366) return false;
    ids.add(row.recordId.toLowerCase());
  }
  return true;
}
