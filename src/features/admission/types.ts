import type { AdmissionStatus } from "@/lib/auth/admission-database";

export type { AdmissionStatus };
export const admissionStatuses = {
  solicitado: "Solicitado",
  enviado: "Enviado",
  conferido: "Conferido",
  correcao: "Correção solicitada",
} satisfies Record<AdmissionStatus, string>;

export const admissionBucket = "admission-documents";
export const admissionDocumentMimeTypes: readonly string[] = ["application/pdf", "image/jpeg", "image/png"];
export const maxAdmissionDocumentBytes = 10 * 1024 * 1024;
export const maxAdmissionDocumentTitle = 120;
export const maxAdmissionDocumentNote = 480;
export const maxAdmissionDocumentFileName = 180;
export const admissionIdPattern = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
export const admissionPathPattern = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}\/[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

export type AdmissionEmployee = { id: string; name: string };
export type AdmissionCheck = { section: "pessoal" | "profissional" | "pagamento"; label: string; complete: boolean };
export type AdmissionEvent = {
  id: string;
  kind: AdmissionStatus;
  createdAt: string;
  actorName: string;
  note: string | null;
  fileId: string | null;
  fileName: string | null;
};
export type AdmissionDocumentRequest = {
  id: string;
  title: string;
  note: string | null;
  status: AdmissionStatus;
  createdAt: string;
  updatedAt: string;
  history: AdmissionEvent[];
};
export type AdmissionRequestInput = { id: string; employeeId: string; title: string; note: string };
export type AdmissionUploadInput = { id: string; requestId: string; fileName: string; mimeType: string; sizeBytes: number };
export type AdmissionReviewInput = { id: string; expectedUpdatedAt: string; status: "conferido" | "correcao"; note: string };
export type AdmissionResult = { ok: boolean; message: string; refresh?: true };
export type AdmissionPrepareResult =
  | { ok: false; message: string; refresh?: true }
  | { ok: true; ready: true }
  | { ok: true; ready: false; path: string; token: string };
