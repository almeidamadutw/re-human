import assert from "node:assert/strict";
import test from "node:test";
import { validSetupBatch, validateNewNames } from "../src/features/team-setup/types.ts";

const id = "00000000-0000-4000-8000-000000000001";
const profileId = "00000000-0000-4000-8000-000000000002";
const row = { source: "new", recordId: id, profileId: null, name: "Ana Souza", openingDays: null };
const batch = (change, referenceDate = null) => ({ changes: [change], referenceDate });

test("saldo em branco cria só a ficha; zero exige uma data real de referência", () => {
  assert.equal(validSetupBatch(batch(row)), true);
  assert.equal(validSetupBatch(batch({ ...row, openingDays: 0 })), false);
  assert.equal(validSetupBatch(batch({ ...row, openingDays: 0 }, "2028-02-29")), true);
  assert.equal(validSetupBatch(batch({ ...row, openingDays: 7 }, "2026-02-29")), false);
  for (const days of [-1, 1.5, 367, "0"]) assert.equal(validSetupBatch(batch({ ...row, openingDays: days }, "2026-12-01")), false);
});

test("um nome colado não vincula um login; selecionar acesso requer seu ID", () => {
  assert.equal(validSetupBatch(batch({ ...row, profileId })), false);
  assert.equal(validSetupBatch(batch({ ...row, source: "profile" })), false);
  assert.equal(validSetupBatch(batch({ ...row, source: "profile", profileId })), true);
  assert.equal(validSetupBatch(batch({ ...row, source: "record" })), false);
  assert.equal(validSetupBatch({ referenceDate: null, changes: [row, { ...row }] }), false);
});

test("reconhece nomes repetidos na coluna e coincidências com a equipe", () => {
  assert.match(validateNewNames(["Flavia  Almeida"], ["FLÁVIA ALMEIDA"]), /já consta/);
  assert.match(validateNewNames(["Ana Silva", "ANA SILVA"], []), /já consta/);
  assert.match(validateNewNames(["Ana Silva\tFinanceiro"], []), /uma coluna/);
  assert.equal(validateNewNames(["Ana Silva", "Ana Cruz"], []), undefined);
});
