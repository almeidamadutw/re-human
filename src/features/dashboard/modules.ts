import {
  BriefcaseBusiness,
  CalendarCheck2,
  CalendarDays,
  CalendarRange,
  CalendarSync,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  FileChartColumn,
  FolderClosed,
  Hourglass,
  TriangleAlert,
  UserRound,
  UsersRound,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type Role = "rh" | "colaborador";

export type ModuleSlug =
  | "aprovacoes"
  | "colaboradores"
  | "preparar-equipe"
  | "escalas"
  | "ferias"
  | "ponto"
  | "fechamento-do-ponto"
  | "checklist-admissao"
  | "banco-de-horas"
  | "ocorrencias"
  | "documentos"
  | "curriculos-e-vagas"
  | "relatorios"
  | "minha-escala"
  | "meu-ponto"
  | "meu-espelho-de-ponto"
  | "minha-admissao"
  | "minhas-solicitacoes"
  | "minhas-ferias"
  | "minhas-ocorrencias"
  | "meu-banco-de-horas"
  | "meus-documentos"
  | "meus-dados"
  | "vagas";

export type DashboardModule = {
  slug: ModuleSlug;
  title: string;
  description: string;
  icon: LucideIcon;
  tone: "mint" | "lime" | "emerald" | "forest";
};

const modulesByRole = {
  rh: [
    { slug: "aprovacoes", title: "Aprovações", description: "Confira as solicitações da equipe.", icon: ClipboardCheck, tone: "forest" },
    { slug: "colaboradores", title: "Colaboradores", description: "Consulte o cadastro da equipe.", icon: UsersRound, tone: "emerald" },
    { slug: "escalas", title: "Escalas", description: "Organize turnos, horários e intervalos.", icon: CalendarRange, tone: "lime" },
    { slug: "preparar-equipe", title: "Preparar equipe", description: "Cadastre pessoas em lote, informe saldos iniciais de férias e confira a escala do mês.", icon: ClipboardList, tone: "mint" },
    { slug: "ferias", title: "Férias", description: "Acompanhe períodos e solicitações.", icon: CalendarDays, tone: "emerald" },
    { slug: "ponto", title: "Ponto e jornada", description: "Confira registros e ajustes de jornada.", icon: Clock3, tone: "mint" },
    { slug: "fechamento-do-ponto", title: "Fechamento do ponto", description: "Revise a competência e feche o espelho de cada colaborador.", icon: CalendarCheck2, tone: "emerald" },
    { slug: "checklist-admissao", title: "Checklist de admissão", description: "Confira as fichas e acompanhe os documentos solicitados.", icon: ClipboardList, tone: "mint" },
    { slug: "banco-de-horas", title: "Banco de horas", description: "Consulte saldos e compensações.", icon: Hourglass, tone: "lime" },
    { slug: "ocorrencias", title: "Ocorrências", description: "Analise faltas, atrasos e justificativas.", icon: TriangleAlert, tone: "lime" },
    { slug: "documentos", title: "Documentos", description: "Gerencie arquivos, termos e contratos.", icon: FolderClosed, tone: "mint" },
    { slug: "curriculos-e-vagas", title: "Currículos e vagas", description: "Publique vagas e acompanhe as candidaturas da unidade.", icon: BriefcaseBusiness, tone: "emerald" },
    { slug: "relatorios", title: "Relatórios", description: "Consulte e exporte o relatório mensal da equipe.", icon: FileChartColumn, tone: "mint" },
  ],
  colaborador: [
    { slug: "minha-escala", title: "Minha escala", description: "Consulte seus turnos e intervalos no calendário.", icon: CalendarRange, tone: "forest" },
    { slug: "meu-ponto", title: "Meu ponto", description: "Consulte seus registros de jornada.", icon: Clock3, tone: "emerald" },
    { slug: "minhas-solicitacoes", title: "Minhas solicitações", description: "Acompanhe seus pedidos e justificativas.", icon: ClipboardList, tone: "lime" },
    { slug: "minhas-ferias", title: "Minhas férias", description: "Consulte períodos e solicite férias.", icon: CalendarCheck2, tone: "emerald" },
    { slug: "minhas-ocorrencias", title: "Minhas ocorrências", description: "Acompanhe seus registros e envie justificativas.", icon: TriangleAlert, tone: "lime" },
    { slug: "meu-banco-de-horas", title: "Meu banco de horas", description: "Veja seu saldo e suas compensações.", icon: CalendarSync, tone: "lime" },
    { slug: "meus-documentos", title: "Meus documentos", description: "Consulte seus arquivos, termos e contratos.", icon: FolderClosed, tone: "mint" },
    { slug: "minha-admissao", title: "Minha admissão", description: "Acompanhe seu checklist e envie os documentos solicitados.", icon: ClipboardList, tone: "mint" },
    { slug: "meu-espelho-de-ponto", title: "Meu espelho de ponto", description: "Consulte e imprima o espelho fechado pelo RH.", icon: CalendarCheck2, tone: "emerald" },
    { slug: "meus-dados", title: "Meus dados", description: "Consulte seus dados e informações de trabalho.", icon: UserRound, tone: "mint" },
    { slug: "vagas", title: "Vagas internas", description: "Candidate-se às vagas da unidade e acompanhe sua candidatura.", icon: BriefcaseBusiness, tone: "emerald" },
  ],
} satisfies Record<Role, readonly DashboardModule[]>;

export function getModules(role: Role): readonly DashboardModule[] {
  return modulesByRole[role];
}

export function getModule(role: Role, slug: string): DashboardModule | undefined {
  return getModules(role).find((module) => module.slug === slug);
}

export function moduleHref(slug: ModuleSlug, role: Role, preview = false): string {
  return preview ? `/demo/${slug}?perfil=${role}` : `/painel/${slug}`;
}
