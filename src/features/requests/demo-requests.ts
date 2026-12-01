import { demoStaff, getDemoProfile } from "@/features/portal/demo";

export const requestTypes = {
  "ajuste-ponto": "Ajuste de ponto",
  compensacao: "Compensação de horas",
} as const;

export const requestStatuses = {
  pendente: "Pendente",
  aprovada: "Aprovada",
  recusada: "Recusada",
} as const;

export type RequestIntent = keyof typeof requestTypes;
export type RequestStatus = keyof typeof requestStatuses;
export type RequestDecision = {
  result: Exclude<RequestStatus, "pendente">;
  date: string;
  note: string;
};

export type DemoRequest = {
  id: string;
  employeeId: string;
  type: RequestIntent;
  date: string;
  reason: string;
  createdAt: string;
  decision?: RequestDecision;
};

export const demoEmployee = getDemoProfile("colaborador");
export const demoReviewer = getDemoProfile("rh");
export const demoRequestKey = "re-human:demo:solicitacoes:v1";
export const maxRequestTextLength = 240;

const otherEmployeeId = "demo-employee-2";
const demoEmployees = new Map(
  demoStaff.filter((employee) => employee.role === "colaborador" && employee.active)
    .map((employee) => [employee.id, employee.fullName]),
);

const sampleRequests: DemoRequest[] = [
  {
    id: "request-demo-2",
    employeeId: otherEmployeeId,
    type: "ajuste-ponto",
    date: "2026-11-26",
    reason: "A marcação do fim do intervalo não apareceu no espelho de ponto.",
    createdAt: "2026-11-27T16:00:00.000Z",
  },
  {
    id: "request-demo-1",
    employeeId: demoEmployee.id,
    type: "compensacao",
    date: "2026-11-25",
    reason: "Gostaria de compensar uma hora na saída, conforme combinado com a equipe.",
    createdAt: "2026-11-23T14:15:00.000Z",
    decision: {
      result: "aprovada",
      date: "2026-11-24T15:00:00.000Z",
      note: "A compensação foi alinhada com a equipe.",
    },
  },
];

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

export function getDemoRequestName(employeeId: string) {
  return demoEmployees.get(employeeId);
}

export function isRequestIntent(value: unknown): value is RequestIntent {
  return value === "ajuste-ponto" || value === "compensacao";
}

export function isRequestDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isEventDate(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function isShortText(value: unknown): value is string {
  return typeof value === "string" && value.length <= maxRequestTextLength;
}

function isDecision(value: unknown): value is RequestDecision {
  if (!value || typeof value !== "object") return false;
  const decision = value as Partial<RequestDecision>;
  return (decision.result === "aprovada" || decision.result === "recusada") &&
    isEventDate(decision.date) && isShortText(decision.note);
}

function isSavedRequest(value: unknown): value is DemoRequest {
  if (!value || typeof value !== "object") return false;
  const request = value as Partial<DemoRequest>;
  return typeof request.id === "string" && request.id.length > 0 &&
    typeof request.employeeId === "string" && demoEmployees.has(request.employeeId) &&
    isRequestIntent(request.type) && isRequestDate(request.date) &&
    isShortText(request.reason) && request.reason.trim().length > 0 &&
    isEventDate(request.createdAt) &&
    (request.decision === undefined || isDecision(request.decision));
}

export function loadDemoRequests(): { requests: DemoRequest[]; writable: boolean } {
  try {
    const raw = window.sessionStorage.getItem(demoRequestKey);
    if (raw === null) return { requests: sampleRequests, writable: true };
    const saved: unknown = JSON.parse(raw);
    if (Array.isArray(saved) && saved.every(isSavedRequest)) {
      return { requests: saved, writable: true };
    }
  } catch {
    // Existing examples stay available when the browser denies access.
  }

  return { requests: sampleRequests, writable: false };
}

export function saveDemoRequests(requests: DemoRequest[]) {
  try {
    window.sessionStorage.setItem(demoRequestKey, JSON.stringify(requests));
    return true;
  } catch {
    return false;
  }
}

export function makeDemoRequest(type: RequestIntent, date: string, reason: string): DemoRequest {
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `request-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    employeeId: demoEmployee.id,
    type,
    date,
    reason,
    createdAt: new Date().toISOString(),
  };
}
