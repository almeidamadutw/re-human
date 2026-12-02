import { createHmac, timingSafeEqual } from "node:crypto";

const maximumAgeSeconds = 60;
export const maxRequestBytes = 16_384;

export const units = { sorocaba: "Sorocaba", salto: "Salto" } as const;
type Unit = keyof typeof units;
export const roles = { rh: "RH", colaborador: "Colaborador" } as const;
type Role = keyof typeof roles;

type Shared = { unit: Unit; actorId: string };
type Operation = Shared & { ticketId: string; operationId: string };
type ProfileChanges = { name: string | null; role: Role | null; status: boolean | null };
export type RequestPayload =
  | (Shared & { action: "accounts.list" | "integrations.list" })
  | (Operation & { action: "account.create"; data: { name: string; email: string; role: Role; status: boolean } })
  | (Operation & { action: "account.update"; data: ProfileChanges & { id: string; email: string | null; targetUnit: Unit | null } })
  | (Operation & { action: "account.code"; data: { id: string } });

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function uuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function option<T extends object>(value: unknown, options: T): value is keyof T {
  return typeof value === "string" && Object.hasOwn(options, value);
}

export function validEmail(raw: unknown) {
  const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value : null;
}

export function validSignature(secret: string, timestamp: string | null, signature: string | null, body: Uint8Array, now = Date.now()) {
  if (!timestamp || !/^\d{10}$/.test(timestamp) || !signature || !/^[\da-f]{64}$/i.test(signature)) return false;
  if (Math.abs(Math.floor(now / 1000) - Number(timestamp)) > maximumAgeSeconds) return false;
  const expected = createHmac("sha256", secret).update(timestamp + ".").update(body).digest();
  return timingSafeEqual(expected, Buffer.from(signature, "hex"));
}

export function parseRequest(raw: unknown): RequestPayload | null {
  const input = object(raw);
  if (!input || input.system !== "re-human" || !option(input.unit, units) || !uuid(input.actorId)) return null;
  const shared = { unit: input.unit, actorId: input.actorId };
  if (input.action === "accounts.list" || input.action === "integrations.list") return { ...shared, action: input.action };
  if (!uuid(input.ticketId) || !uuid(input.operationId)) return null;
  const operation = { ...shared, ticketId: input.ticketId, operationId: input.operationId };
  const data = object(input.data);
  if (!data) return null;
  const name = typeof data.name === "string" ? data.name.trim() : null;
  const email = validEmail(data.email);
  const role = option(data.role, roles) ? data.role : null;
  const status = data.status === "active" ? true : data.status === "inactive" ? false : null;
  if ((data.name !== undefined && (!name || name.length > 160)) ||
    (data.email !== undefined && !email) || (data.role !== undefined && !role) ||
    (data.status !== undefined && status === null)) return null;
  if (input.action === "account.create" && name && email && role) {
    return { ...operation, action: input.action, data: { name, email, role, status: status ?? true } };
  }
  if (!uuid(data.id)) return null;
  if (input.action === "account.code") {
    if (data.kind !== undefined && data.kind !== "reset") return null;
    return { ...operation, action: input.action, data: { id: data.id } };
  }
  if (input.action !== "account.update") return null;
  const selected = object(data.fields)?.target_unit;
  const targetUnit = option(selected, units) ? selected : null;
  if (selected && !targetUnit) return null;
  if (!name && !role && status === null && !targetUnit) return null;
  return { ...operation, action: input.action, data: { id: data.id, name, email, role, status, targetUnit } };
}
