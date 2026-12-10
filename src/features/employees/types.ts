export const employeeFieldLimits = {
  fullName: 160,
  jobTitle: 100,
  department: 100,
  employmentType: 60,
  supervisorName: 160,
} as const;

export type EmployeeFields = {
  fullName: string;
  jobTitle: string;
  department: string;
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

export const employeePrivateFieldLimits = {
  socialName: 160,
  birthDate: 10,
  cpf: 14,
  rg: 30,
  phone: 32,
  email: 254,
  postalCode: 9,
  street: 160,
  addressNumber: 20,
  complement: 120,
  neighborhood: 100,
  city: 100,
  state: 2,
  emergencyName: 160,
  emergencyPhone: 32,
  emergencyRelationship: 60,
  pixKeyType: 10,
  pixKey: 254,
  pixHolder: 160,
} as const;

export type EmployeePrivateDetails = Record<keyof typeof employeePrivateFieldLimits, string>;

export const emptyPrivateDetails: EmployeePrivateDetails = {
  socialName: "",
  birthDate: "",
  cpf: "",
  rg: "",
  phone: "",
  email: "",
  postalCode: "",
  street: "",
  addressNumber: "",
  complement: "",
  neighborhood: "",
  city: "",
  state: "",
  emergencyName: "",
  emergencyPhone: "",
  emergencyRelationship: "",
  pixKeyType: "",
  pixKey: "",
  pixHolder: "",
};

export const pixKeyTypes = {
  cpf: "CPF",
  cnpj: "CNPJ",
  email: "E-mail",
  telefone: "Telefone",
  aleatoria: "Chave aleatória",
} as const;

export type SaveEmployeeInput = EmployeeFields & {
  id: string;
  profileId: string | null;
  updatedAt: string | null;
  details: EmployeePrivateDetails;
};
export type EmployeeProfile = { id: string; fullName: string; active: boolean };
export type EmployeeActionResult = { ok: boolean; message: string; refresh?: true };
export type EmployeeDetailsResult = { ok: true; details: EmployeePrivateDetails; updatedAt: string } | { ok: false; message: string };

export function formatWeeklyLoad(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours} h ${remainder} min` : `${hours} h`;
}

export function formatAdmissionDate(value: string) {
  return value.split("-").reverse().join("/");
}
