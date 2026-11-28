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
  | "escalas"
  | "ferias"
  | "ponto"
  | "banco-de-horas"
  | "ocorrencias"
  | "documentos"
  | "curriculos-e-vagas"
  | "relatorios"
  | "minha-escala"
  | "meu-ponto"
  | "minhas-solicitacoes"
  | "minhas-ferias"
  | "meu-banco-de-horas"
  | "meus-documentos"
  | "meus-dados"
  | "vagas";

export type DashboardModule = {
  slug: ModuleSlug;
  title: string;
  description: string;
  icon: LucideIcon;
  tone: "sage" | "blue" | "plum" | "amber";
};

const modulesByRole = {
  rh: [
    { slug: "aprovacoes", title: "Aprovações", description: "Confira as solicitações da equipe.", icon: ClipboardCheck, tone: "sage" },
    { slug: "colaboradores", title: "Colaboradores", description: "Consulte o cadastro da equipe.", icon: UsersRound, tone: "blue" },
    { slug: "escalas", title: "Escalas", description: "Organize turnos, horários e intervalos.", icon: CalendarRange, tone: "plum" },
    { slug: "ferias", title: "Férias", description: "Acompanhe períodos e solicitações.", icon: CalendarDays, tone: "blue" },
    { slug: "ponto", title: "Ponto e jornada", description: "Confira registros e ajustes de jornada.", icon: Clock3, tone: "sage" },
    { slug: "banco-de-horas", title: "Banco de horas", description: "Consulte saldos e compensações.", icon: Hourglass, tone: "amber" },
    { slug: "ocorrencias", title: "Ocorrências", description: "Analise faltas, atrasos e justificativas.", icon: TriangleAlert, tone: "amber" },
    { slug: "documentos", title: "Documentos", description: "Gerencie arquivos, termos e contratos.", icon: FolderClosed, tone: "sage" },
    { slug: "curriculos-e-vagas", title: "Currículos e vagas", description: "Acompanhe a seleção e as vagas.", icon: BriefcaseBusiness, tone: "plum" },
    { slug: "relatorios", title: "Relatórios", description: "Consulte informações da equipe.", icon: FileChartColumn, tone: "blue" },
  ],
  colaborador: [
    { slug: "minha-escala", title: "Minha escala", description: "Veja seus horários, turnos e intervalos.", icon: CalendarRange, tone: "sage" },
    { slug: "meu-ponto", title: "Meu ponto", description: "Consulte seus registros de jornada.", icon: Clock3, tone: "blue" },
    { slug: "minhas-solicitacoes", title: "Minhas solicitações", description: "Acompanhe seus pedidos e justificativas.", icon: ClipboardList, tone: "plum" },
    { slug: "minhas-ferias", title: "Minhas férias", description: "Consulte períodos e solicite férias.", icon: CalendarCheck2, tone: "blue" },
    { slug: "meu-banco-de-horas", title: "Meu banco de horas", description: "Veja seu saldo e suas compensações.", icon: CalendarSync, tone: "amber" },
    { slug: "meus-documentos", title: "Meus documentos", description: "Consulte seus arquivos, termos e contratos.", icon: FolderClosed, tone: "sage" },
    { slug: "meus-dados", title: "Meus dados", description: "Consulte seus dados e informações de trabalho.", icon: UserRound, tone: "blue" },
    { slug: "vagas", title: "Vagas internas", description: "Consulte as oportunidades divulgadas na clínica.", icon: BriefcaseBusiness, tone: "plum" },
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
