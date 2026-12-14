import type { UnitOption } from "@/lib/auth/profile";
import type { ModuleSlug } from "./modules";

type ReviewModule = "aprovacoes" | "ferias" | "ocorrencias" | "checklist-admissao";
type NoticeModule = "minhas-solicitacoes" | "minhas-ferias" | "minhas-ocorrencias" | "minha-admissao";

export type DashboardPendingItem = {
  id: string;
  title: string;
  detail: string;
  employeeName: string;
  at: string;
} & (
  | { module: Exclude<ReviewModule, "checklist-admissao">; employeeRecordId?: never }
  | { module: "checklist-admissao"; employeeRecordId: string }
);

export type DashboardUnitPending = UnitOption & {
  items: DashboardPendingItem[];
  incomplete?: boolean;
};

export type DashboardNotice = {
  id: string;
  itemId: string;
  module: NoticeModule;
  title: string;
  detail: string;
  at: string;
  note?: string | null;
};

export type DashboardActivity = {
  pending?: DashboardUnitPending[];
  notices?: DashboardNotice[];
  noticesIncomplete?: boolean;
};

const targetPrefixes: Record<ReviewModule | NoticeModule, string> = {
  aprovacoes: "solicitacao",
  "minhas-solicitacoes": "solicitacao",
  ferias: "ferias",
  "minhas-ferias": "ferias",
  ocorrencias: "ocorrencia",
  "minhas-ocorrencias": "ocorrencia",
  "checklist-admissao": "documento",
  "minha-admissao": "documento",
};

const itemIdPattern = /^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

export function dashboardTargetAnchor(module: ModuleSlug | NoticeModule, itemId: unknown) {
  if (typeof itemId !== "string" || !itemIdPattern.test(itemId) || !Object.hasOwn(targetPrefixes, module)) return "";
  const prefix = targetPrefixes[module as keyof typeof targetPrefixes];
  return `#${prefix}-${itemId.toLowerCase()}`;
}

export function dashboardReviewHref(module: ModuleSlug, itemId: unknown, employeeRecordId: unknown) {
  const base = `/painel/${module}`;
  const anchor = dashboardTargetAnchor(module, itemId);
  if (module !== "checklist-admissao") return `${base}${anchor}`;
  if (typeof employeeRecordId !== "string" || !itemIdPattern.test(employeeRecordId)) return base;

  const query = new URLSearchParams({ colaborador: employeeRecordId.toLowerCase() });
  return `${base}?${query}${anchor}`;
}
