import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { parseRequest, validSignature } from "../src/lib/central-support/protocol.ts";

const actorId = "11111111-1111-4111-8111-111111111111";
const ticketId = "22222222-2222-4222-8222-222222222222";
const operationId = "33333333-3333-4333-8333-333333333333";
const accountId = "44444444-4444-4444-8444-444444444444";
const base = { system: "re-human", unit: "salto", actorId, ticketId, operationId };

test("requires a Hub ticket and supports only the declared roles and units", () => {
  assert.equal(parseRequest({ ...base, system: "sterya", action: "accounts.list" }), null);
  assert.equal(parseRequest({ ...base, unit: "outra", action: "accounts.list" }), null);
  assert.equal(parseRequest({ ...base, ticketId: null, action: "account.code", data: { id: accountId } }), null);
  assert.equal(parseRequest({ ...base, action: "account.create", data: { name: "Fictício Silva", email: "teste@example.com", role: "admin" } }), null);
  assert.equal(parseRequest({ ...base, action: "account.update", data: { id: accountId, fields: { target_unit: "mentoria" } } }), null);
  assert.equal(parseRequest({ ...base, action: "integration.update", data: { id: accountId } }), null);
  const firstAccess = parseRequest({ ...base, action: "account.create", data: { name: "Fictício Silva", email: " TESTE@example.com ", role: "rh" } });
  assert.deepEqual(firstAccess?.data, { name: "Fictício Silva", email: "teste@example.com", role: "rh", status: true });
  const transfer = parseRequest({ ...base, action: "account.update", data: { id: accountId, status: "inactive", fields: { target_unit: "sorocaba" } } });
  assert.deepEqual(transfer?.data, { id: accountId, name: null, email: null, role: null, status: false, targetUnit: "sorocaba" });
});

test("binds HMAC authentication to the unmodified payload and a 60-second window", () => {
  const secret = "fictional-bridge-secret-for-local-tests";
  const now = 1_796_000_000_000;
  const timestamp = String(now / 1000);
  const payload = Buffer.from(JSON.stringify({ ...base, action: "accounts.list" }));
  const tag = createHmac("sha256", secret).update(timestamp + ".").update(payload).digest("hex");
  assert.equal(validSignature(secret, timestamp, tag, payload, now), true);
  assert.equal(validSignature(secret, timestamp, tag, payload, now + 60_000), true);
  assert.equal(validSignature(secret, timestamp, tag, payload, now + 61_000), false);
  assert.equal(validSignature(secret, timestamp, tag, Buffer.concat([payload, Buffer.from(" ")]), now), false);
  assert.equal(validSignature(secret, timestamp, tag.slice(2), payload, now), false);
});
