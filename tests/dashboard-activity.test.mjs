import assert from "node:assert/strict";
import { test } from "node:test";
import { dashboardReviewHref, dashboardTargetAnchor } from "../src/features/dashboard/activity.ts";

const request = "11111111-2222-4333-8444-555555555555";
const employee = "AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE";

test("abre a ficha admissional e o documento pelo ID de cada registro", () => {
  assert.equal(
    dashboardReviewHref("checklist-admissao", request, employee),
    `/painel/checklist-admissao?colaborador=${employee.toLowerCase()}#documento-${request}`,
  );
  assert.equal(dashboardTargetAnchor("minha-admissao", request), `#documento-${request}`);
});

test("valida os IDs enviados pelo formulário do painel", () => {
  assert.equal(dashboardReviewHref("checklist-admissao", request, "//site.example"), "/painel/checklist-admissao");
  assert.equal(dashboardReviewHref("checklist-admissao", request, null), "/painel/checklist-admissao");
  assert.equal(
    dashboardReviewHref("checklist-admissao", "#outro", employee),
    `/painel/checklist-admissao?colaborador=${employee.toLowerCase()}`,
  );
});

test("mantém os links de pendências dos outros módulos", () => {
  assert.equal(dashboardReviewHref("aprovacoes", request, employee), `/painel/aprovacoes#solicitacao-${request}`);
  assert.equal(dashboardReviewHref("ferias", request, null), `/painel/ferias#ferias-${request}`);
  assert.equal(dashboardReviewHref("ocorrencias", request, null), `/painel/ocorrencias#ocorrencia-${request}`);
});
