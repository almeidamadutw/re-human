"use server";

import { redirect } from "next/navigation";
import { dashboardReviewHref } from "@/features/dashboard/activity";
import { getModule } from "@/features/dashboard/modules";
import { requireProfile } from "./profile";
import { setSelectedRhUnit } from "./unit-preference";

export async function selectRhUnit(formData: FormData): Promise<void> {
  const profile = await requireProfile();
  const requestedUnit = formData.get("unitId");

  if (
    profile.role !== "rh" ||
    typeof requestedUnit !== "string" ||
    !profile.unitOptions?.some(({ id }) => id === requestedUnit)
  ) {
    redirect("/painel");
  }

  await setSelectedRhUnit(requestedUnit);
  const module = formData.get("module");
  const destination = typeof module === "string" ? getModule("rh", module) : undefined;
  redirect(destination
    ? dashboardReviewHref(destination.slug, formData.get("itemId"), formData.get("employeeRecordId"))
    : "/painel");
}
