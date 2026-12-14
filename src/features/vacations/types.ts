import type { EmployeeVacationStatus } from "@/lib/auth/database";

export type VacationStatus = EmployeeVacationStatus;

export const vacationStatuses = {
  pendente: "Pendente",
  aprovada: "Aprovada",
  recusada: "Recusada",
  cancelada: "Cancelada",
} satisfies Record<VacationStatus, string>;

export const maxVacationNote = 240;

export type VacationEmployee = { id: string; name: string };

export type VacationEntry = {
  id: string;
  employeeId: string;
  employeeName: string;
  startDate: string;
  endDate: string;
  status: VacationStatus;
  note: string | null;
  createdAt: string;
  createdByName: string;
  decidedAt: string | null;
  decidedByName: string | null;
  decisionNote: string | null;
  cancelledAt: string | null;
  cancelledByName: string | null;
  cancellationNote: string | null;
};

export type VacationCreateInput = { id: string; employeeId: string; startDate: string; endDate: string; note: string };
export type VacationUpdateInput = {
  id: string;
  status: Exclude<VacationStatus, "pendente">;
  expectedStatus: "pendente" | "aprovada";
  note: string;
};
export type VacationResult = { ok: boolean; message: string; refresh?: true };
