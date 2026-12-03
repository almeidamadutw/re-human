import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import type { Database, Role } from "./database";
import { hubOrigin } from "./hubServer";
import { getAuthClient, getHubSession } from "./server";
import { getSelectedRhUnit } from "./unit-preference";

export type UnitOption = { id: string; name: string };

export type Profile = {
  id: string;
  fullName: string;
  role: Role;
  unitId: string;
  unitName: string;
  unitOptions?: UnitOption[];
};

export type StaffMember = {
  id: string;
  fullName: string;
  role: Role;
  active: boolean;
};

export async function getActiveProfile(client: SupabaseClient<Database>, id: string) {
  const { data, error } = await client
    .from("profiles")
    .select("id, full_name, role, unit_id, units!inner(name)")
    .eq("id", id)
    .eq("active", true)
    .maybeSingle();

  if (error || !data || !data.units || (data.role !== "rh" && data.role !== "colaborador")) {
    return null;
  }

  return {
    id: data.id,
    fullName: data.full_name,
    role: data.role,
    unitId: data.unit_id,
    unitName: data.units.name,
  } satisfies Profile;
}

export const getProfile = cache(async (): Promise<Profile | null> => {
  const client = await getAuthClient();

  if (!client) {
    return null;
  }

  const hub = await getHubSession();
  let id = hub?.grant.subject;
  if (!hubOrigin()) {
    const { data, error } = await client.auth.getClaims();
    if (error || data?.claims?.is_anonymous === true) return null;
    id = data?.claims?.sub;
  }
  if (!id) return null;

  const profile = await getActiveProfile(client, id);
  if (!profile) return null;
  if (profile.role !== "rh") return !hub || hub.grant.units.includes(profile.unitId) ? profile : null;

  const [{ data: units, error: unitError }, preferredUnit] = await Promise.all([
    client.from("units").select("id, name").order("name"),
    getSelectedRhUnit(),
  ]);
  if (unitError || !units?.length) return hub ? null : profile;
  const allowed = hub ? units.filter(unit => hub.grant.units.includes(unit.id)) : units;
  if (!allowed.length) return null;

  const selectedUnit = allowed.find((unit) => unit.id === preferredUnit) ?? allowed.find((unit) => unit.id === profile.unitId) ?? allowed[0];
  return {
    ...profile,
    unitId: selectedUnit?.id ?? profile.unitId,
    unitName: selectedUnit?.name ?? profile.unitName,
    unitOptions: allowed,
  };
});

export async function requireProfile(): Promise<Profile> {
  const profile = await getProfile();

  if (!profile) {
    redirect("/entrar");
  }

  return profile;
}

export const getStaffDirectory = cache(async (): Promise<StaffMember[]> => {
  const profile = await requireProfile();

  if (profile.role !== "rh") {
    notFound();
  }

  const client = await getAuthClient();

  if (!client) {
    throw new Error("A conexão com o RH está indisponível.");
  }

  const { data, error } = await client
    .from("profiles")
    .select("id, full_name, role, active")
    .eq("unit_id", profile.unitId)
    .order("full_name")
    .order("id");

  if (error) {
    throw new Error("A lista de colaboradores está indisponível.");
  }

  return data.map(({ id, full_name, role, active }) => ({
    id,
    fullName: full_name,
    role,
    active,
  }));
});
