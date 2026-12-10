export const employeeFieldLimits = {
  fullName: 160,
  jobTitle: 100,
  department: 100,
  registrationNumber: 40,
  employmentType: 60,
  supervisorName: 160,
} as const;

export type EmployeeFields = {
  fullName: string;
  jobTitle: string;
  department: string;
  registrationNumber: string;
  admissionDate: string;
  employmentType: string;
  supervisorName: string;
  weeklyMinutes: number | null;
  active: boolean;
};

export type EmployeeEntry = EmployeeFields & {
  id: string;
  profileId: string | null;
  profileName?: string;
  profileRole?: "rh" | "colaborador";
  profileActive?: boolean;
  updatedAt: string | null;
};

export type SaveEmployeeInput = EmployeeFields & { id: string; profileId: string | null; updatedAt: string | null };
export type EmployeeProfile = { id: string; fullName: string; active: boolean };
export type EmployeeActionResult = { ok: boolean; message: string; refresh?: true };

export function formatWeeklyLoad(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours} h ${remainder} min` : `${hours} h`;
}

export function formatAdmissionDate(value: string) {
  return value.split("-").reverse().join("/");
}
