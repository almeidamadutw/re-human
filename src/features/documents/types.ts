import type { EmployeeDocumentCategory } from "@/lib/auth/database";

export type DocumentCategory = EmployeeDocumentCategory;
export const documentCategories = {
  contrato: "Contrato",
  termo: "Termo",
  holerite: "Holerite",
  comprovante: "Comprovante",
  outro: "Outro",
} satisfies Record<DocumentCategory, string>;

export const documentBucket = "employee-documents";
export const maxDocumentBytes = 10 * 1024 * 1024;
export const documentMimeTypes: readonly string[] = ["application/pdf", "image/jpeg", "image/png"];
export const documentIdPattern = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

export type DocumentEmployee = { id: string; name: string };
export type DocumentUploadInput = {
  id: string;
  employeeId: string;
  title: string;
  category: DocumentCategory;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
};
export type DocumentEntry = DocumentUploadInput & {
  employeeName: string;
  availableAt: string;
  createdByName: string;
};
export type PrepareDocumentResult =
  | { ok: false; message: string }
  | { ok: true; ready: true }
  | { ok: true; ready: false; path: string; token: string };
export type DocumentResult = { ok: boolean; message: string };
