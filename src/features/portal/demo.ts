import type { Profile, StaffMember } from "@/lib/auth/profile";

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
