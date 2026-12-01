export function supportHref(category?: "alteracao_senha" | "ativacao_acesso", unit?: string) {
  const parameters = new URLSearchParams({ sistema: "re-human" });
  if (category) parameters.set("categoria", category);
  const unitName = unit?.trim().toLowerCase();
  if (unitName === "sorocaba") parameters.set("unidade", "sorocaba");
  if (unitName === "salto" || unitName === "salto de pirapora") parameters.set("unidade", "salto");
  return `https://www.ceoclubmentoria.app.br/central-suporte?${parameters}`;
}
