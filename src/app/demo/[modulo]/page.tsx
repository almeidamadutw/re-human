import { notFound } from "next/navigation";
import { getModule } from "@/features/dashboard/modules";
import { demoStaff, getDemoProfile, getDemoShifts } from "@/features/portal/demo";
import { getDemoRecruitment } from "@/features/portal/demo-recruitment";
import { getDemoReport } from "@/features/portal/demo-report";
import { ModulePage } from "@/features/portal/module-page";
import { RecruitmentScreen } from "@/features/recruitment/recruitment-screen";
import { ReportScreen } from "@/features/reports/report-screen";
import { ShiftScreen } from "@/features/shifts/shift-screen";
import { getShiftPeriod } from "@/features/shifts/validation";

export default async function DemoModulePage({
  params,
  searchParams,
}: {
  params: Promise<{ modulo: string }>;
  searchParams: Promise<{
    perfil?: string | string[];
    mes?: string | string[];
    colaborador?: string | string[];
    tipo?: string | string[];
    data?: string | string[];
  }>;
}) {
  const [{ modulo }, query] = await Promise.all([params, searchParams]);
  const { perfil, mes, colaborador } = query;
  const profile = getDemoProfile(perfil);
  const module = getModule(profile.role, modulo);
  if (!module) notFound();

  if (module.slug === "curriculos-e-vagas" || module.slug === "vagas") {
    return (
      <ModulePage module={module} profile={profile} staff={demoStaff} preview>
        <RecruitmentScreen role={profile.role} unitName={profile.unitName} {...getDemoRecruitment(profile)} preview />
      </ModulePage>
    );
  }

  if (module.slug === "relatorios") {
    const { month } = getShiftPeriod(mes);
    return (
      <ModulePage module={module} profile={profile} staff={demoStaff} preview>
        <ReportScreen month={month} data={getDemoReport(month, colaborador)} preview />
      </ModulePage>
    );
  }

  if (module.slug !== "escalas" && module.slug !== "minha-escala") {
    return <ModulePage module={module} profile={profile} staff={demoStaff} query={query} preview />;
  }

  const members = demoStaff.filter((member) => member.role === "colaborador");
  const selectedEmployeeId = profile.role === "rh"
    ? members.find((member) => member.id === colaborador)?.id
    : profile.id;
  const { month, today } = getShiftPeriod(mes);
  const demoShifts = getDemoShifts(month);

  return (
    <ModulePage module={module} profile={profile} staff={demoStaff} preview>
      <ShiftScreen
        mode={profile.role}
        month={month}
        today={today}
        shifts={profile.role === "rh" ? demoShifts : demoShifts.filter((shift) => shift.employeeId === profile.id)}
        members={profile.role === "rh" ? members : undefined}
        selectedEmployeeId={selectedEmployeeId}
        preview
      />
    </ModulePage>
  );
}
