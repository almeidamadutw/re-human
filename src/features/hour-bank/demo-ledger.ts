import { demoStaff, getDemoProfile } from "@/features/portal/demo";
import type { LedgerEntry, LedgerMember } from "./ledger";

const employees = [
  { id: "demo-employee", openingMinutes: 45 },
  { id: "demo-employee-2", openingMinutes: -60 },
];

const samplePeriods: { employeeId: string; day: string; label: string; minutes: number }[][] = [
  [
    { employeeId: "demo-employee", day: "08", label: "Crédito de horas", minutes: 90 },
    { employeeId: "demo-employee", day: "20", label: "Compensação registrada", minutes: -60 },
    { employeeId: "demo-employee-2", day: "11", label: "Crédito de horas", minutes: 45 },
    { employeeId: "demo-employee-2", day: "23", label: "Compensação registrada", minutes: -60 },
  ],
  [
    { employeeId: "demo-employee", day: "07", label: "Crédito de horas", minutes: 120 },
    { employeeId: "demo-employee", day: "16", label: "Compensação registrada", minutes: -75 },
    { employeeId: "demo-employee-2", day: "10", label: "Ajuste positivo", minutes: 30 },
    { employeeId: "demo-employee-2", day: "22", label: "Compensação registrada", minutes: -30 },
  ],
  [
    { employeeId: "demo-employee", day: "05", label: "Crédito de horas", minutes: 150 },
    { employeeId: "demo-employee", day: "12", label: "Compensação registrada", minutes: -90 },
    { employeeId: "demo-employee", day: "19", label: "Ajuste positivo", minutes: 45 },
    { employeeId: "demo-employee-2", day: "09", label: "Crédito de horas", minutes: 60 },
    { employeeId: "demo-employee-2", day: "18", label: "Compensação registrada", minutes: -135 },
  ],
];

export function getDemoLedger(month: string, role: "rh" | "colaborador") {
  const [year, monthNumber] = month.split("-").map(Number);
  const months = samplePeriods.map((_, index) =>
    new Date(Date.UTC(year, monthNumber - samplePeriods.length + index, 1)).toISOString().slice(0, 7),
  );
  const ownId = getDemoProfile("colaborador").id;
  const members: LedgerMember[] = [];

  for (const employee of employees) {
    if (role === "colaborador" && employee.id !== ownId) continue;
    const staffMember = demoStaff.find((member) => member.id === employee.id);
    if (staffMember) members.push({ ...employee, name: staffMember.fullName });
  }

  const memberIds = new Set(members.map((member) => member.id));
  const entries: LedgerEntry[] = samplePeriods.flatMap((period, index) =>
    period.filter((entry) => memberIds.has(entry.employeeId)).map(({ day, ...entry }) => ({
      ...entry,
      date: `${months[index]}-${day}`,
    })),
  );

  return { members, months, entries };
}
