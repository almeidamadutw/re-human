import type { ApplicationEntry, VacancyEntry } from "@/features/recruitment/types";
import type { Profile } from "@/lib/auth/profile";
import { getDemoProfile } from "./demo";

const recruiter = getDemoProfile("rh").fullName;
const employee = getDemoProfile("colaborador");

const vacancies: VacancyEntry[] = [
  {
    id: "demo-vaga-recepcao",
    title: "Assistente de recepção",
    description: "Atendimento aos pacientes, confirmação de consultas e organização da agenda da unidade.",
    status: "aberto",
    createdAt: "2026-12-02T13:00:00Z",
    createdByName: recruiter,
    updatedAt: "2026-12-02T13:00:00Z",
    closedAt: null,
  },
  {
    id: "demo-vaga-auxiliar",
    title: "Auxiliar de saúde bucal",
    description: "Apoio aos atendimentos odontológicos e preparo das salas e dos materiais.",
    status: "aberto",
    createdAt: "2026-12-04T14:00:00Z",
    createdByName: recruiter,
    updatedAt: "2026-12-04T14:00:00Z",
    closedAt: null,
  },
  {
    id: "demo-vaga-administrativo",
    title: "Assistente administrativo",
    description: "Organização de documentos da unidade e apoio às rotinas administrativas.",
    status: "encerrado",
    createdAt: "2026-11-16T13:00:00Z",
    createdByName: recruiter,
    updatedAt: "2026-12-01T18:00:00Z",
    closedAt: "2026-12-01T18:00:00Z",
  },
];

const applications: ApplicationEntry[] = [
  {
    id: "demo-candidatura-interna",
    vacancyId: "demo-vaga-recepcao",
    vacancyTitle: "Assistente de recepção",
    employeeId: employee.id,
    name: employee.fullName,
    email: null,
    phone: null,
    note: "Tenho interesse em atuar no atendimento e na organização da agenda.",
    status: "entrevista",
    cvFileName: null,
    cvMimeType: null,
    cvSizeBytes: null,
    cvAvailableAt: null,
    createdAt: "2026-12-03T15:00:00Z",
    createdByName: employee.fullName,
    updatedAt: "2026-12-08T17:00:00Z",
  },
  {
    id: "demo-candidatura-externa",
    vacancyId: "demo-vaga-auxiliar",
    vacancyTitle: "Auxiliar de saúde bucal",
    employeeId: null,
    name: "Lívia Exemplo",
    email: "livia@example.com",
    phone: null,
    note: "Candidatura recebida para a unidade de Sorocaba.",
    status: "em_analise",
    cvFileName: "Curriculo-de-exemplo.pdf",
    cvMimeType: "application/pdf",
    cvSizeBytes: 32_000,
    cvAvailableAt: "2026-12-07T16:00:00Z",
    createdAt: "2026-12-07T16:00:00Z",
    createdByName: recruiter,
    updatedAt: "2026-12-09T14:00:00Z",
  },
];

export function getDemoRecruitment(profile: Pick<Profile, "id" | "role">) {
  if (profile.role === "rh") return { vacancies, applications };

  const ownApplications = applications.filter((application) => application.employeeId === profile.id);
  const appliedVacancies = new Set(ownApplications.map((application) => application.vacancyId));
  return {
    vacancies: vacancies.filter((vacancy) => vacancy.status === "aberto" || appliedVacancies.has(vacancy.id)),
    applications: ownApplications,
  };
}
