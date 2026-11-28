import type { Metadata } from "next";
import { Dashboard } from "@/features/dashboard/dashboard";
import { getDemoProfile } from "@/features/portal/demo";

export const metadata: Metadata = { title: "Demonstração" };

export default async function DemoPage({
  searchParams,
}: {
  searchParams: Promise<{ perfil?: string | string[] }>;
}) {
  const { perfil } = await searchParams;
  const profile = getDemoProfile(perfil);

  return <Dashboard role={profile.role} name={profile.fullName} unit={profile.unitName} preview />;
}
