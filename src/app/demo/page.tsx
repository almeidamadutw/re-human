import { authorizeDemo } from "@/lib/auth/support-beta";
import { HubFrameStatus } from "@/features/dashboard/hub-links";
import { hubUrl } from "@/lib/auth/hub-config";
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
  const supportBeta = await authorizeDemo();
  const { perfil } = await searchParams;
  const profile = getDemoProfile(perfil);

  return (
    <>
      {supportBeta && <HubFrameStatus origin={hubUrl("/").origin} action="ready" />}
      <Dashboard supportBeta={supportBeta} role={profile.role} name={profile.fullName} unit={profile.unitName} activity={getDemoDashboardActivity(profile)} preview />
    </>
  );
}
