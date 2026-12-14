import { calculateHourBank, type HourBankPunch } from "@/features/hour-bank/calculation";
import { buildReport, type ReportPerson } from "@/features/reports/report";
import { getMonthRange } from "@/features/shifts/validation";
import { demoStaff, getDemoShifts } from "./demo";

const employees: ReportPerson[] = demoStaff.filter((person) => person.role === "colaborador").map((person) => ({
  id: person.id,
  profileId: person.id,
  fullName: person.fullName,
  active: person.active,
}));

function punchesForMonth(month: string): HourBankPunch[] {
  return [
    { employeeId: "demo-employee", date: `${month}-02`, times: ["08:57", "12:03", "13:03", "18:00"] },
    { employeeId: "demo-employee-2", date: `${month}-03`, times: ["08:29", "12:35", "17:32"] },
    { employeeId: "demo-employee", date: `${month}-05`, times: ["07:58", "12:03"] },
  ].flatMap(({ employeeId, date, times }) => times.map((time) => ({ employeeId, date, time })));
}

export function getDemoReport(month: string, selection: string | string[] | undefined) {
  const selectedEmployeeId = employees.find((person) => person.id === selection)?.id;
  const people = selectedEmployeeId ? employees.filter((person) => person.id === selectedEmployeeId) : employees;
  const { start, end } = getMonthRange(month);
  const closingDay = new Date(`${start}T12:00:00Z`);
  closingDay.setUTCDate(0);
  const previousMonth = closingDay.toISOString().slice(0, 7);
  const punches = punchesForMonth(month);

  const bank = calculateHourBank({
    month,
    today: end,
    shifts: [...getDemoShifts(previousMonth), ...getDemoShifts(month)],
    punches: [...punchesForMonth(previousMonth), ...punches],
    requests: [],
  });

  const report = buildReport(month, people, {
    punches,
    bank,
    vacations: [
      { employeeId: "demo-employee", startDate: `${month}-18`, endDate: `${month}-22`, status: "aprovada" },
      { employeeId: "demo-employee-2", startDate: `${month}-26`, endDate: `${month}-27`, status: "pendente" },
    ],
    occurrences: [
      { employeeId: "demo-employee", status: "justificada" },
      { employeeId: "demo-employee-2", status: "em_analise" },
    ],
  });
  return { employees, selectedEmployeeId, report };
}
