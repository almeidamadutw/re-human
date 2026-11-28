import { notFound } from "next/navigation";
import { getModule } from "@/features/dashboard/modules";
import { demoStaff, getDemoProfile } from "@/features/portal/demo";
import { ModulePage } from "@/features/portal/module-page";

export default async function DemoModulePage({
  params,
  searchParams,
}: {
  params: Promise<{ modulo: string }>;
  searchParams: Promise<{ perfil?: string | string[] }>;
}) {
  const [{ modulo }, { perfil }] = await Promise.all([params, searchParams]);
  const profile = getDemoProfile(perfil);
  const module = getModule(profile.role, modulo);
  if (!module) notFound();

  return <ModulePage module={module} profile={profile} staff={demoStaff} preview />;
}
