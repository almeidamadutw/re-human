import type { EmployeeOccurrenceStatus, EmployeeOccurrenceType } from "@/lib/auth/database";

export type OccurrenceType = EmployeeOccurrenceType;
export type OccurrenceStatus = EmployeeOccurrenceStatus;

export const occurrenceTypes = {
  falta: "Falta",
  atraso: "Atraso",
  saida_antecipada: "Saída antecipada",
  outro: "Outro",
} satisfies Record<OccurrenceType, string>;

export const occurrenceStatuses = {
  aguardando_justificativa: "Aguardando justificativa",
  em_analise: "Em análise",
  justificada: "Justificada",
  nao_justificada: "Não justificada",
  cancelada: "Cancelada",
} satisfies Record<OccurrenceStatus, string>;

export const maxOccurrenceNote = 480;
export type OccurrenceEmployee = { id: string; name: string };

export type OccurrenceEntry = {
  id: string;
  employeeId: string;
  employeeName: string;
  date: string;
  type: OccurrenceType;
  note: string | null;
  minutes: number | null;
  status: OccurrenceStatus;
  createdAt: string;
  createdByName: string;
  justification: string | null;
  submittedAt: string | null;
  submittedByName: string | null;
  decisionNote: string | null;
  decidedAt: string | null;
  decidedByName: string | null;
  cancellationNote: string | null;
  cancelledAt: string | null;
  cancelledByName: string | null;
  cancelledFromStatus: Exclude<OccurrenceStatus, "cancelada"> | null;
};

export type OccurrenceCreateInput = {
  id: string;
  employeeId: string;
  date: string;
  type: OccurrenceType;
  note: string;
  minutes: number | null;
};

export type OccurrenceUpdateInput = {
  id: string;
  status: Exclude<OccurrenceStatus, "aguardando_justificativa">;
  expectedStatus: Exclude<OccurrenceStatus, "cancelada">;
  note: string;
};
export type OccurrenceResult = { ok: boolean; message: string; refresh?: true };
