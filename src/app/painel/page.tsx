import type { Metadata } from "next";
import { getDashboardActivity } from "@/features/dashboard/activity-data";
import { Dashboard } from "@/features/dashboard/dashboard";
import { HubFrameStatus } from "@/features/dashboard/hub-links";
import { requireProfile } from "@/lib/auth/profile";
import { signOutAction } from "@/lib/auth/actions";
import { isEmbeddedHubSession } from "@/lib/auth/hub";
import { hubUrl } from "@/lib/auth/hub-config";

export const metadata: Metadata = { title: "Início" };
export const dynamic = "force-dynamic";

export default async function PanelPage() {
  const profile = await requireProfile();
  const [embedded, activity] = await Promise.all([isEmbeddedHubSession(), getDashboardActivity(profile)]);
  const hub = hubUrl("/espaco/");
  return (
    <>
      {embedded && <HubFrameStatus origin={hub.origin} action="ready" />}
      <Dashboard
        subject={profile.id}
        role={profile.role}
        name={profile.fullName}
        unit={profile.unitName}
        unitId={profile.unitId}
        unitOptions={profile.unitOptions}
        activity={activity}
        hubHref={embedded ? undefined : hub.href}
        signOutAction={embedded ? undefined : signOutAction}
      />
    </>
  );
}
