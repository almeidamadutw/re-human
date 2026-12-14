import type { AdmissionCheck, AdmissionDocumentRequest } from "@/features/admission/types";
import type { DashboardActivity } from "@/features/dashboard/activity";
import { analyzeMonthlyPoint, getMonthlyMirror, type MonthlyClosingPage, type MonthlyClosingPerson } from "@/features/monthly-closing/model";
import { getMonthRange } from "@/features/shifts/validation";
import type { MonthlyClosingRow, MonthlyPointRequest, MonthlyPointSnapshot } from "@/lib/auth/monthly-closing-database";
import type { Profile } from "@/lib/auth/profile";
import { demoStaff, getDemoProfile, getDemoShifts } from "./demo";

const reviewer = getDemoProfile("rh");
const worker = getDemoProfile("colaborador");
const employees = demoStaff.filter((member) => member.role === "colaborador" && member.active)
  .map(({ id, fullName }) => ({ id, name: fullName }));

export const demoAdmissionCorrectionId = "00000000-0000-4000-8000-000000000042";

export function demoClosingMonth(month: string | string[] | undefined, currentMonth: string) {
  if (typeof month === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) return month;
  const firstDay = new Date(`${currentMonth}-01T12:00:00Z`);
  firstDay.setUTCDate(0);
  return firstDay.toISOString().slice(0, 7);
}

function closingDetail(month: string, employee: (typeof employees)[number]) {
  const own = employee.id === worker.id;
  const days = own
    ? [{ day: "02", times: ["08:57", "12:03", "13:03", "17:45"] }, { day: "05", times: ["07:58", "12:03"] }]
    : [{ day: "03", times: ["08:29", "12:35", "17:32"] }];
  const requests: MonthlyPointRequest[] = own ? [{
    id: "demo-mirror-adjustment",
    request_date: `${month}-02`,
    request_type: "ajuste-ponto",
    status: "aprovada",
    decided_at: `${month}-03T14:00:00Z`,
    requested_minutes: null,
    requested_time: "18:00:00",
    adjustment_operation: "substituir",
    original_punch_time: "17:45:00",
    effective_punch_time: "18:00:00",
    adjustment_recorded_at: `${month}-03T14:00:00Z`,
  }] : [{
    id: "demo-unresolved-compensation",
    request_date: `${month}-03`,
    request_type: "compensacao",
    status: "pendente",
    decided_at: null,
    requested_minutes: 15,
    requested_time: null,
    adjustment_operation: null,
    original_punch_time: null,
    effective_punch_time: null,
    adjustment_recorded_at: null,
  }];
  const snapshot: MonthlyPointSnapshot = {
    version: 1,
    unitId: reviewer.unitId,
    unitName: reviewer.unitName,
    employeeId: employee.id,
    employeeName: employee.name,
    month,
    shifts: getDemoShifts(month).filter((shift) => shift.employeeId === employee.id).map((shift) => ({
      shift_date: shift.date,
      starts_at: shift.startsAt,
      ends_at: shift.endsAt,
      break_starts_at: shift.breakStartsAt,
      break_ends_at: shift.breakEndsAt,
    })),
    punches: days.flatMap(({ day, times }) => times.map((time) => ({ punch_date: `${month}-${day}`, punch_time: `${time}:00` }))),
    requests,
    vacations: own ? [{ startDate: `${month}-21`, endDate: `${month}-24` }] : [],
  };
  const { start, end } = getMonthRange(month);
  const closed: MonthlyClosingRow | undefined = own ? {
    id: "demo-closed-month",
    unit_id: snapshot.unitId,
    employee_id: employee.id,
    month_start: start,
    snapshot,
    source_revision: "demo",
    closed_at: `${end.slice(0, 7)}-02T14:00:00Z`,
    closed_by: reviewer.id,
    closed_by_name: reviewer.fullName,
    closing_note: null,
    reopened_at: null,
    reopened_by: null,
    reopened_by_name: null,
    reopen_reason: null,
  } : undefined;
  return { snapshot, analysis: analyzeMonthlyPoint(snapshot, end), closed, history: [] };
}

export function getDemoClosing(profile: Profile, month: string, selection: string | string[] | undefined): MonthlyClosingPage {
  if (profile.role === "colaborador") {
    const employee = employees.find(({ id }) => id === profile.id);
    return { people: [], detail: employee && closingDetail(month, employee) };
  }

  const people: MonthlyClosingPerson[] = [];
  let detail: MonthlyClosingPage["detail"];
  for (const employee of employees) {
    const data = closingDetail(month, employee);
    if (employee.id === selection) detail = data;
    people.push({
      ...employee,
      status: data.closed ? "Fechado" : "Com pendências",
      issues: data.analysis.calculation.issues.length,
      pending: data.analysis.pending.length,
      vacationDays: getMonthlyMirror(data.snapshot, data.analysis).filter((day) => day.vacation).length,
    });
  }
  return { people, employeeId: detail?.snapshot.employeeId, detail };
}

function demoAdmissionDocuments(employee: (typeof employees)[number]): AdmissionDocumentRequest[] {
  if (employee.id !== worker.id) {
    return [{
      id: "00000000-0000-4000-8000-000000000043",
      title: "Comprovante de escolaridade",
      note: "Envie o certificado de conclusão.",
      status: "solicitado",
      createdAt: "2026-12-09T15:00:00Z",
      updatedAt: "2026-12-09T15:00:00Z",
      history: [{
        id: "demo-school-request",
        kind: "solicitado",
        actorName: reviewer.fullName,
        createdAt: "2026-12-09T15:00:00Z",
        note: "Envie o certificado de conclusão.",
        fileId: null,
        fileName: null,
      }],
    }];
  }
  return [{
    id: demoAdmissionCorrectionId,
    title: "Comprovante de endereço",
    note: "Envie um comprovante com endereço legível.",
    status: "correcao",
    createdAt: "2026-12-07T15:00:00Z",
    updatedAt: "2026-12-10T13:00:00Z",
    history: [
      { id: "demo-address-request", kind: "solicitado", actorName: reviewer.fullName, createdAt: "2026-12-07T15:00:00Z",
        note: null, fileId: null, fileName: null },
      { id: "demo-address-upload", kind: "enviado", actorName: employee.name, createdAt: "2026-12-09T14:00:00Z",
        note: null, fileId: "demo-address-file", fileName: "comprovante-ficticio.pdf" },
      { id: "demo-address-review", kind: "correcao", actorName: reviewer.fullName, createdAt: "2026-12-10T13:00:00Z",
        note: "A imagem está cortada. Envie o documento completo.", fileId: null, fileName: null },
    ],
  }];
}

export function getDemoAdmission(profile: Profile, selection: string | string[] | undefined) {
  const isRh = profile.role === "rh";
  const selectedEmployee = employees.find(({ id }) => id === (isRh ? selection : profile.id))
    ?? (isRh ? employees[0] : undefined);

  const checks: AdmissionCheck[] = isRh && selectedEmployee ? [
    { section: "pessoal", label: "CPF", complete: true },
    { section: "pessoal", label: "Endereço", complete: false },
    { section: "profissional", label: "Cargo", complete: true },
    { section: "profissional", label: "Jornada semanal", complete: true },
    { section: "pagamento", label: "Dados do Pix", complete: selectedEmployee.id === worker.id },
  ] : [];
  return {
    employeeOptions: isRh ? employees : selectedEmployee ? [selectedEmployee] : [],
    selectedEmployee,
    checks,
    requests: selectedEmployee ? demoAdmissionDocuments(selectedEmployee) : [],
  };
}

export function getDemoDashboardActivity(profile: Profile): DashboardActivity {
  if (profile.role === "rh") {
    return {
      pending: [{
        id: profile.unitId,
        name: profile.unitName,
        items: [{
          id: "request-demo-2",
          module: "aprovacoes",
          title: "Ajuste de ponto",
          detail: "26/11/2026",
          employeeName: "Isabela Duarte",
          at: "2026-11-27T16:00:00Z",
        }],
      }],
    };
  }

  const document = getDemoAdmission(profile, undefined).requests.find((request) => request.id === demoAdmissionCorrectionId);
  const event = document?.history.find((entry) => entry.kind === "correcao");
  return {
    notices: document && event ? [{
      id: event.id,
      itemId: document.id,
      module: "minha-admissao",
      title: "Correção de documento solicitada",
      detail: document.title,
      at: event.createdAt,
      note: event.note,
    }] : [],
  };
}
