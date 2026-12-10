import "server-only";

import { getStaffDirectory, type Profile, type StaffMember } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import type { Database } from "@/lib/auth/database";
import type { EmployeeEntry, EmployeeFields, EmployeeProfile } from "./types";

const recordFields = "id, profile_id, full_name, job_title, department, registration_number, admission_date, employment_type, supervisor_name, weekly_minutes, active, updated_at";
type EmployeeRow = Omit<Database["public"]["Tables"]["employee_records"]["Row"], "unit_id" | "created_at" | "created_by" | "updated_by">;

type Directory = { entries: EmployeeEntry[]; availableProfiles: EmployeeProfile[]; error?: string };

function toFields(row: EmployeeRow): EmployeeFields {
  return {
    fullName: row.full_name,
    jobTitle: row.job_title ?? "",
    department: row.department ?? "",
    registrationNumber: row.registration_number ?? "",
    admissionDate: row.admission_date ?? "",
    employmentType: row.employment_type ?? "",
    supervisorName: row.supervisor_name ?? "",
    weeklyMinutes: row.weekly_minutes,
    active: row.active,
  };
}

function profileDetails(profile: StaffMember | undefined) {
  return { profileName: profile?.fullName, profileRole: profile?.role, profileActive: profile?.active };
}

export async function getEmployeeDirectory(profile: Profile): Promise<Directory> {
  const unavailable = { entries: [], availableProfiles: [], error: "Não foi possível carregar os cadastros desta unidade. Atualize a página." };
  const client = await getAuthClient();
  if (!client || profile.role !== "rh") return unavailable;

  const [staff, records] = await Promise.all([
    getStaffDirectory().catch(() => null),
    (async () => {
      const rows: EmployeeRow[] = [];
      const pageSize = 250;
      let lastId: string | undefined;
      while (true) {
        const query = client.from("employee_records").select(recordFields).eq("unit_id", profile.unitId).order("id").limit(pageSize);
        if (lastId) query.gt("id", lastId);
        const { data, error } = await query;
        if (error) return null;
        rows.push(...data);
        if (data.length < pageSize) return rows;
        lastId = data[data.length - 1].id;
      }
    })(),
  ]);
  if (!staff || !records) return unavailable;

  const existingProfiles = new Map(staff.map((person) => [person.id, person]));
  const linked = new Set(records.map((row) => row.profile_id));
  const entries: EmployeeEntry[] = records.map((row) => ({
    ...toFields(row),
    id: row.id,
    profileId: row.profile_id,
    updatedAt: row.updated_at,
    ...profileDetails(row.profile_id ? existingProfiles.get(row.profile_id) : undefined),
  }));
  const availableProfiles: EmployeeProfile[] = [];
  for (const person of staff) {
    if (linked.has(person.id)) continue;
    entries.push({
      id: person.id,
      profileId: person.id,
      updatedAt: null,
      fullName: person.fullName,
      jobTitle: "",
      department: "",
      registrationNumber: "",
      admissionDate: "",
      employmentType: "",
      supervisorName: "",
      weeklyMinutes: null,
      active: person.active,
      ...profileDetails(person),
    });
    if (person.role === "colaborador") {
      availableProfiles.push({ id: person.id, fullName: person.fullName, active: person.active });
    }
  }
  return { entries, availableProfiles };
}

export async function getOwnEmployeeRecord(profile: Profile): Promise<{ employee?: EmployeeFields; loadError?: string }> {
  const unavailable = { loadError: "Não foi possível carregar os dados funcionais. Atualize a página para tentar novamente." };
  const client = await getAuthClient();
  if (!client || profile.role !== "colaborador") return unavailable;

  const { data, error } = await client.from("employee_records").select(recordFields)
    .eq("unit_id", profile.unitId)
    .eq("profile_id", profile.id)
    .maybeSingle();
  if (error) return unavailable;
  return data ? { employee: toFields(data) } : {};
}
