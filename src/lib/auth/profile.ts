import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { cache } from "react";
import type { Database, Role } from "./database";
import { getHubToken, isEmbeddedHubSession } from "./hub";
import { hubUrl } from "./hub-config";
import { renewNativeHubSession } from "./hub-native";
import { getAuthClient, isHubExclusive } from "./server";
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
    .select("id, full_name, role, unit_id")
    .eq("id", id)
    .eq("active", true)
    .maybeSingle();

  if (error || !data || (data.role !== "rh" && data.role !== "colaborador")) {
    return null;
  }

  return {
    id: data.id,
    fullName: data.full_name,
    role: data.role,
    unitId: data.unit_id,
  } satisfies Omit<Profile, "unitName">;
}

export const getProfile = cache(async (): Promise<Profile | null> => {
  const client = await getAuthClient();

  if (!client) {
    return null;
  }

  const { data, error } = await client.auth.getClaims();
  const claims = data?.claims;

  if (error || !claims || typeof claims.sub !== "string" || claims.is_anonymous === true) {
    return null;
  }

  const hubToken = await getHubToken();
  if (hubToken) {
    if (!claims.session_id || !await renewNativeHubSession(claims.session_id, hubToken)) return null;
  } else if (await isHubExclusive()) {
    return null;
  }

  const [profile, { data: units, error: unitError }, preferredUnit] = await Promise.all([
    getActiveProfile(client, claims.sub),
    client.from("units").select("id, name").order("name"),
    getSelectedRhUnit(),
  ]);
  if (!profile || unitError || !units?.length) return null;

  const homeUnit = units.find((unit) => unit.id === profile.unitId);
  if (profile.role === "colaborador") return homeUnit ? { ...profile, unitName: homeUnit.name } : null;

  const selectedUnit = units.find((unit) => unit.id === preferredUnit) ?? homeUnit ?? units[0];
  return {
    ...profile,
    unitId: selectedUnit.id,
    unitName: selectedUnit.name,
    unitOptions: units,
  };
});

export async function requireProfile(): Promise<Profile> {
  const profile = await getProfile();

  if (!profile) {
    if (await isEmbeddedHubSession() || (await headers()).get("sec-fetch-dest") === "iframe") {
      redirect("/acesso-hub/?embed=1");
    }
    redirect(await isHubExclusive() ? hubUrl("/espaco/").href : "/entrar");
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

  const staff: StaffMember[] = [];
  const pageSize = 500;
  let cursor: string | undefined;
  for (;;) {
    const query = client.from("profiles").select("id, full_name, role, active")
      .eq("unit_id", profile.unitId).order("id").limit(pageSize);
    if (cursor) query.gt("id", cursor);
    const { data, error } = await query;
    if (error) throw new Error("A lista de colaboradores está indisponível.");
    for (const person of data) {
      staff.push({ id: person.id, fullName: person.full_name, role: person.role, active: person.active });
    }
    if (data.length < pageSize) break;
    cursor = data[data.length - 1].id;
  }
  return staff.sort((a, b) => a.fullName.localeCompare(b.fullName, "pt-BR") || a.id.localeCompare(b.id));
});
