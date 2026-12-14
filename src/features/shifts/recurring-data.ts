import "server-only";

import type { Profile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import { toShiftTemplate, type ShiftTemplate } from "./recurring-types";

export async function getRecurringTemplates(profile: Profile): Promise<{ templates: ShiftTemplate[]; templateError?: string }> {
  if (profile.role !== "rh") return { templates: [] };

  const client = await getAuthClient();
  const unavailable = { templates: [], templateError: "Não foi possível carregar os modelos de escala. Atualize a página e tente novamente." };
  if (!client) return unavailable;

  const { data, error } = await client.from("shift_templates")
    .select("id, name, days, updated_at")
    .eq("unit_id", profile.unitId)
    .order("name")
    .order("id");
  if (error) return unavailable;

  return { templates: data.map(toShiftTemplate) };
}
