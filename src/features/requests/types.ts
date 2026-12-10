import type { EmployeeRequestStatus, EmployeeRequestType, PointAdjustmentOperation } from "@/lib/auth/database";

export type { PointAdjustmentOperation };

export const requestTypes = {
  "ajuste-ponto": "Ajuste de ponto",
  compensacao: "Compensação de horas",
} satisfies Record<EmployeeRequestType, string>;

export const requestStatuses = {
  pendente: "Pendente",
  aprovada: "Aprovada",
  recusada: "Recusada",
} satisfies Record<EmployeeRequestStatus, string>;

export const maxRequestTextLength = 240;

export type RequestIntent = EmployeeRequestType;
export type RequestStatus = EmployeeRequestStatus;
export type DecisionResult = Exclude<RequestStatus, "pendente">;

export type CreateRequestInput = {
  id: string;
  type: RequestIntent;
  date: string;
  reason: string;
  minutes: number | null;
  time: string | null;
};

export type DecideRequestInput = { id: string; result: DecisionResult; note: string };

export type PointAdjustmentInput = {
  id: string;
  operation: PointAdjustmentOperation;
  originalTime: string | null;
  effectiveTime: string | null;
  approvePending: boolean;
  note: string;
};

export type RequestRecord = CreateRequestInput & {
  employeeId: string;
  employeeName: string;
  createdAt: string;
  decision?: { result: DecisionResult; date: string; note: string; reviewerName: string };
  adjustment?: {
    operation: PointAdjustmentOperation;
    originalTime: string | null;
    effectiveTime: string | null;
    recordedAt: string;
    recordedByName: string;
  };
};

export type RequestActionResult = { ok: boolean; message: string; refresh?: true };

const dayFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeZone: "UTC",
});

const eventFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

export function formatRequestDay(value: string) {
  return dayFormatter.format(new Date(`${value}T12:00:00Z`));
}

export function formatRequestEvent(value: string) {
  return eventFormatter.format(new Date(value));
}

export function isRequestIntent(value: unknown): value is RequestIntent {
  return value === "ajuste-ponto" || value === "compensacao";
}

export function isRequestDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function isDecisionResult(value: unknown): value is DecisionResult {
  return value === "aprovada" || value === "recusada";
}

export function isPointAdjustmentOperation(value: unknown): value is PointAdjustmentOperation {
  return value === "adicionar" || value === "substituir" || value === "remover";
}
