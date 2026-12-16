import "server-only";

import type { Profile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import type { TeamPerson } from "./types";

export async function getTeamSetup(profile: Profile, month: string): Promise<{ people: TeamPerson[]; error?: string }> {
  const unavailable = { people: [], error: "Não foi possível carregar a equipe. Atualize a página para tentar novamente." };
  if (profile.role !== "rh") return unavailable;
  const client = await getAuthClient();
  if (!client) return unavailable;
  const { data, error } = await client.rpc("get_team_setup", { request_unit_id: profile.unitId, month_start: month + "-01" });
  if (error || !data) return unavailable;
  return { people: data.sort((a, b) => a.name.localeCompare(b.name, "pt-BR")) };
}
