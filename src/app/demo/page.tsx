import type { Metadata } from "next";
import { Dashboard } from "@/features/dashboard/dashboard";
import { getDemoProfile } from "@/features/portal/demo";
import { getDemoDashboardActivity } from "@/features/portal/demo-rh-operations";

export const metadata: Metadata = { title: "Demonstração" };

export default async function DemoPage({
  searchParams,
}: {
  searchParams: Promise<{ perfil?: string | string[] }>;
}) {
  const { perfil } = await searchParams;
  const profile = getDemoProfile(perfil);

  return (
    <Dashboard role={profile.role} name={profile.fullName} unit={profile.unitName} activity={getDemoDashboardActivity(profile)} preview />
  );
}
