import type { Metadata } from "next";
import { Dashboard } from "@/features/dashboard/dashboard";
import { requireProfile } from "@/lib/auth/profile";
import { signOutAction } from "@/lib/auth/actions";
import { hubUrl } from "@/lib/auth/hub-config";

export const metadata: Metadata = { title: "Início" };
export const dynamic = "force-dynamic";

export default async function PanelPage() {
  const profile = await requireProfile();
  return (
    <Dashboard
      role={profile.role}
      name={profile.fullName}
      unit={profile.unitName}
      unitId={profile.unitId}
      unitOptions={profile.unitOptions}
      hubHref={hubUrl("/espaco/").href}
      signOutAction={signOutAction}
    />
  );
}
