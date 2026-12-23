import { authorizeDemo } from "@/lib/auth/support-beta";
import { notFound } from "next/navigation";
import { AdmissionScreen } from "@/features/admission/admission-screen";
import { getModule } from "@/features/dashboard/modules";
import { MonthlyClosingScreen } from "@/features/monthly-closing/monthly-closing-screen";
import { demoStaff, getDemoProfile, getDemoShifts } from "@/features/portal/demo";
import { getDemoRecruitment } from "@/features/portal/demo-recruitment";
import { getDemoReport } from "@/features/portal/demo-report";
import { demoClosingMonth, getDemoAdmission, getDemoClosing } from "@/features/portal/demo-rh-operations";
import { DemoDocuments, DemoOccurrences, DemoVacations } from "@/features/portal/demo-team";
import { ModulePage } from "@/features/portal/module-page";
import { RecruitmentScreen } from "@/features/recruitment/recruitment-screen";
import { ReportScreen } from "@/features/reports/report-screen";
import { ShiftScreen } from "@/features/shifts/shift-screen";
import { getShiftPeriod } from "@/features/shifts/validation";
import { TeamSetupScreen } from "@/features/team-setup/team-setup-screen";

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
  await authorizeDemo();
  const [{ modulo }, query] = await Promise.all([params, searchParams]);
  const { perfil, mes, colaborador } = query;
  const profile = getDemoProfile(perfil);
  const module = getModule(profile.role, modulo);
  if (!module) notFound();

  const { today } = getShiftPeriod(undefined);
  const TeamScreen = module.slug === "ferias" || module.slug === "minhas-ferias" ? DemoVacations
    : module.slug === "ocorrencias" || module.slug === "minhas-ocorrencias" ? DemoOccurrences
    : module.slug === "documentos" || module.slug === "meus-documentos" ? DemoDocuments : null;
  if (TeamScreen) {
    return <ModulePage module={module} profile={profile} staff={demoStaff} preview>
      <TeamScreen key={module.slug} role={profile.role} today={today} />
    </ModulePage>;
  }

  if (module.slug === "preparar-equipe") {
    const { month } = getShiftPeriod(mes);
    return <ModulePage module={module} profile={profile} staff={demoStaff} preview>
      <TeamSetupScreen key={month} month={month} unitName={profile.unitName} preview people={[
        { recordId: null, profileId: "00000000-0000-4000-8000-000000000212", name: "Isabela Duarte", profileActive: true,
          department: null, needsLinkReview: false, openingDays: null, referenceDate: null, shiftDays: 1 },
        { recordId: "00000000-0000-4000-8000-000000000310", profileId: "00000000-0000-4000-8000-000000000210",
          name: "Marina Torres", profileActive: true, department: "Recepção", needsLinkReview: false,
          openingDays: null, referenceDate: null, shiftDays: 2 },
      ]} />
    </ModulePage>;
  }

  if (module.slug === "fechamento-do-ponto" || module.slug === "meu-espelho-de-ponto") {
    const month = demoClosingMonth(mes, getShiftPeriod(undefined).month);
    return (
      <ModulePage module={module} profile={profile} staff={demoStaff} preview>
        <MonthlyClosingScreen role={profile.role} month={month} data={getDemoClosing(profile, month, colaborador)} preview />
      </ModulePage>
    );
  }

  if (module.slug === "checklist-admissao" || module.slug === "minha-admissao") {
    return (
      <ModulePage module={module} profile={profile} staff={demoStaff} preview>
        <AdmissionScreen role={profile.role} {...getDemoAdmission(profile, colaborador)} preview />
      </ModulePage>
    );
  }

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
  const { month } = getShiftPeriod(mes);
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
