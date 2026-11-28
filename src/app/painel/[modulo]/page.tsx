import { notFound } from "next/navigation";
import { getModule } from "@/features/dashboard/modules";
import { ModulePage } from "@/features/portal/module-page";
import { getStaffDirectory, requireProfile } from "@/lib/auth/profile";

export default async function PanelModulePage({ params }: { params: Promise<{ modulo: string }> }) {
  const [{ modulo }, profile] = await Promise.all([params, requireProfile()]);
  const module = getModule(profile.role, modulo);
  if (!module) notFound();

  const staff = module.slug === "colaboradores" ? await getStaffDirectory() : [];
  return <ModulePage module={module} profile={profile} staff={staff} />;
}
