import type { RecruitmentApplicationStatus, RecruitmentVacancyStatus } from "@/lib/auth/database";

export type VacancyStatus = RecruitmentVacancyStatus;
export type ApplicationStatus = RecruitmentApplicationStatus;

export const vacancyStatuses = {
  aberto: "Aberta",
  encerrado: "Encerrada",
} satisfies Record<VacancyStatus, string>;

export const applicationStatuses = {
  recebida: "Recebida",
  em_analise: "Em análise",
  entrevista: "Entrevista",
  aprovada: "Aprovada",
  recusada: "Recusada",
} satisfies Record<ApplicationStatus, string>;

export const maxVacancyTitle = 120;
export const maxVacancyDescription = 2000;
export const maxCandidateName = 120;
export const maxCandidateEmail = 254;
export const maxCandidatePhone = 40;
export const maxCandidateNote = 480;
export const maxRecruitmentCvFileName = 180;
export const maxRecruitmentCvBytes = 10 * 1024 * 1024;
export const recruitmentCvMimeType = "application/pdf";
export const recruitmentCvBucket = "recruitment-cvs";
export const recruitmentIdPattern = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

export type VacancyInput = { id: string; title: string; description: string };
export type VacancyEditInput = VacancyInput & { updatedAt: string };
export type VacancyStatusInput = { id: string; status: VacancyStatus; updatedAt: string };
export type VacancyEntry = VacancyEditInput & {
  status: VacancyStatus;
  createdAt: string;
  createdByName: string;
  closedAt: string | null;
};

export type CvInput = { fileName: string; mimeType: string; sizeBytes: number };
export type CvAttachmentInput = { id: string; cv: CvInput };

export type ApplicationInput = {
  id: string;
  vacancyId: string;
  name?: string;
  email?: string;
  phone?: string;
  note?: string;
  cv?: CvInput;
};

export type ApplicationStatusInput = {
  id: string;
  status: ApplicationStatus;
  expectedStatus: ApplicationStatus;
  updatedAt: string;
};

export type ApplicationEntry = {
  id: string;
  vacancyId: string;
  vacancyTitle: string;
  employeeId: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  note: string | null;
  status: ApplicationStatus;
  cvFileName: string | null;
  cvMimeType: string | null;
  cvSizeBytes: number | null;
  cvAvailableAt: string | null;
  createdAt: string;
  createdByName: string;
  updatedAt: string;
};

export type RecruitmentResult = { ok: boolean; message: string; refresh?: true };
export type PrepareApplicationResult =
  | { ok: false; message: string; refresh?: true }
  | { ok: true; ready: true }
  | { ok: true; ready: false; path: string; token: string };
