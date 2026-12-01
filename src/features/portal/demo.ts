import type { Profile, StaffMember } from "@/lib/auth/profile";
import type { Shift } from "@/features/shifts/types";

export function getDemoProfile(role: string | string[] | undefined): Profile {
  const isEmployee = role === "colaborador";
  return {
    id: isEmployee ? "demo-employee" : "demo-hr",
    fullName: isEmployee ? "Marina Torres" : "Camila Nunes",
    role: isEmployee ? "colaborador" : "rh",
    unitId: "sorocaba",
    unitName: "Sorocaba",
  };
}

export const demoStaff: StaffMember[] = [
  { id: "demo-hr", fullName: "Camila Nunes", role: "rh", active: true },
  { id: "demo-employee-2", fullName: "Isabela Duarte", role: "colaborador", active: true },
  { id: "demo-employee", fullName: "Marina Torres", role: "colaborador", active: true },
  { id: "demo-employee-3", fullName: "Rafaela Dias", role: "colaborador", active: false },
];

export function getDemoShifts(month: string): Shift[] {
  return [
    { employeeId: "demo-employee", day: "02", startsAt: "09:00", endsAt: "18:00", breakStartsAt: "12:00", breakEndsAt: "13:00" },
    { employeeId: "demo-employee-2", day: "03", startsAt: "08:30", endsAt: "17:30", breakStartsAt: "12:30", breakEndsAt: "13:30" },
    { employeeId: "demo-employee", day: "05", startsAt: "08:00", endsAt: "12:00", breakStartsAt: null, breakEndsAt: null },
  ].map(({ day, ...shift }) => ({
    ...shift,
    id: `demo-${month}-${day}`,
    date: `${month}-${day}`,
    updatedAt: `${month}-01T12:00:00Z`,
  }));
}
