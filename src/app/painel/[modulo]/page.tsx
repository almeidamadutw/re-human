import { notFound } from "next/navigation";
import { getAttendanceData } from "@/features/attendance/data";
import { ImportedAttendanceScreen } from "@/features/attendance/imported-attendance-screen";
import { getModule } from "@/features/dashboard/modules";
import { finalizeDocument, prepareDocument } from "@/features/documents/actions";
import { getDocuments } from "@/features/documents/data";
import { DocumentScreen } from "@/features/documents/document-screen";
import { loadEmployeeDetails, saveEmployee } from "@/features/employees/actions";
import { getEmployeeDirectory, getOwnEmployeeRecord } from "@/features/employees/data";
import { EmployeeDirectory } from "@/features/employees/employee-directory";
import { getHourBank } from "@/features/hour-bank/data";
import { LiveHourBankScreen } from "@/features/hour-bank/hour-bank-screen";
import { createOccurrence, updateOccurrence } from "@/features/occurrences/actions";
import { getOccurrences } from "@/features/occurrences/data";
import { OccurrenceScreen } from "@/features/occurrences/occurrence-screen";
import { ModulePage } from "@/features/portal/module-page";
import { SelfProfile } from "@/features/portal/self-profile";
import {
  changeVacancyStatus, createVacancy, finalizeCv, prepareApplication, prepareCv, updateApplication, updateVacancy,
} from "@/features/recruitment/actions";
import { getRecruitment } from "@/features/recruitment/data";
import { RecruitmentScreen } from "@/features/recruitment/recruitment-screen";
import { getReports } from "@/features/reports/data";
import { ReportScreen } from "@/features/reports/report-screen";
import { createRequest, decideRequest, recordPointAdjustment } from "@/features/requests/actions";
import { getRequests } from "@/features/requests/data";
import { LiveRequestScreen } from "@/features/requests/request-screen";
import { isRequestDate, isRequestIntent } from "@/features/requests/types";
import { cancelShift, saveShift } from "@/features/shifts/actions";
import { getShifts } from "@/features/shifts/data";
import { ShiftScreen } from "@/features/shifts/shift-screen";
import { getShiftPeriod } from "@/features/shifts/validation";
import { createVacation, updateVacation } from "@/features/vacations/actions";
import { getVacations } from "@/features/vacations/data";
import { VacationScreen } from "@/features/vacations/vacation-screen";
import { getStaffDirectory, requireProfile } from "@/lib/auth/profile";

export default async function PanelModulePage({ params, searchParams }: {
  params: Promise<{ modulo: string }>;
  searchParams: Promise<{
    mes?: string | string[];
    colaborador?: string | string[];
    tipo?: string | string[];
    data?: string | string[];
  }>;
}) {
  const [{ modulo }, query, profile] = await Promise.all([params, searchParams, requireProfile()]);
  const { mes, colaborador } = query;
  const module = getModule(profile.role, modulo);
  if (!module) notFound();

  if (module.slug === "curriculos-e-vagas" || module.slug === "vagas") {
    const recruitment = await getRecruitment(profile);
    const isRH = profile.role === "rh";
    return (
      <ModulePage module={module} profile={profile} staff={[]}>
        <RecruitmentScreen
          role={profile.role}
          unitName={profile.unitName}
          {...recruitment}
          onCreateVacancy={isRH ? createVacancy.bind(null, profile.unitId) : undefined}
          onUpdateVacancy={isRH ? updateVacancy.bind(null, profile.unitId) : undefined}
          onChangeVacancy={isRH ? changeVacancyStatus.bind(null, profile.unitId) : undefined}
          onUpdateApplication={isRH ? updateApplication.bind(null, profile.unitId) : undefined}
          onPrepareApplication={prepareApplication.bind(null, profile.unitId)}
          onPrepareCv={prepareCv.bind(null, profile.unitId)}
          onFinalizeCv={finalizeCv.bind(null, profile.unitId)}
        />
      </ModulePage>
    );
  }

  if (module.slug === "relatorios") {
    const { month, today } = getShiftPeriod(mes);
    const data = await getReports(profile, month, today, colaborador);
    return (
      <ModulePage module={module} profile={profile} staff={[]}>
        <ReportScreen month={month} unitId={profile.unitId} data={data} />
      </ModulePage>
    );
  }

  if (module.slug === "documentos" || module.slug === "meus-documentos") {
    const documents = await getDocuments(profile);
    return (
      <ModulePage module={module} profile={profile} staff={[]}>
        <DocumentScreen
          role={profile.role}
          {...documents}
          onPrepare={profile.role === "rh" ? prepareDocument.bind(null, profile.unitId) : undefined}
          onFinalize={profile.role === "rh" ? finalizeDocument.bind(null, profile.unitId) : undefined}
        />
      </ModulePage>
    );
  }

  if (module.slug === "colaboradores") {
    const { entries, availableProfiles, error } = await getEmployeeDirectory(profile);
    return (
      <ModulePage module={module} profile={profile} staff={[]}>
        <EmployeeDirectory
          entries={entries}
          availableProfiles={availableProfiles}
          unitName={profile.unitName}
          onSave={saveEmployee.bind(null, profile.unitId)}
          onLoadDetails={loadEmployeeDetails.bind(null, profile.unitId)}
          error={error}
        />
      </ModulePage>
    );
  }

  if (module.slug === "meus-dados") {
    const { employee, loadError } = await getOwnEmployeeRecord(profile);
    return (
      <ModulePage module={module} profile={profile} staff={[]}>
        <SelfProfile profile={profile} employee={employee} loadError={loadError} />
      </ModulePage>
    );
  }

  if (module.slug === "ferias" || module.slug === "minhas-ferias") {
    const vacations = await getVacations(profile);
    return (
      <ModulePage module={module} profile={profile} staff={[]}>
        <VacationScreen
          role={profile.role}
          {...vacations}
          onCreate={createVacation.bind(null, profile.unitId)}
          onUpdate={updateVacation.bind(null, profile.unitId)}
        />
      </ModulePage>
    );
  }

  if (module.slug === "ocorrencias" || module.slug === "minhas-ocorrencias") {
    const occurrences = await getOccurrences(profile);
    return (
      <ModulePage module={module} profile={profile} staff={[]}>
        <OccurrenceScreen
          role={profile.role}
          {...occurrences}
          onCreate={profile.role === "rh" ? createOccurrence.bind(null, profile.unitId) : undefined}
          onUpdate={updateOccurrence.bind(null, profile.unitId)}
        />
      </ModulePage>
    );
  }

  if (module.slug === "aprovacoes" || module.slug === "minhas-solicitacoes") {
    const { requests, error } = await getRequests(profile);
    const isRH = profile.role === "rh";
    return (
      <ModulePage module={module} profile={profile} staff={[]}>
        <LiveRequestScreen
          role={profile.role}
          requests={requests}
          error={error}
          intent={isRequestIntent(query.tipo) ? query.tipo : undefined}
          date={isRequestDate(query.data) ? query.data : undefined}
          onCreate={isRH ? undefined : createRequest.bind(null, profile.unitId)}
          onDecide={isRH ? decideRequest.bind(null, profile.unitId) : undefined}
          onAdjust={isRH ? recordPointAdjustment.bind(null, profile.unitId) : undefined}
        />
      </ModulePage>
    );
  }

  if (module.slug === "banco-de-horas" || module.slug === "meu-banco-de-horas") {
    const { month, today } = getShiftPeriod(mes);
    const isRH = profile.role === "rh";
    const staff = isRH ? (await getStaffDirectory()).filter((member) => member.role === "colaborador") : [];
    const members = isRH
      ? staff.map(({ id, fullName }) => ({ id, name: fullName }))
      : [{ id: profile.id, name: profile.fullName }];
    const selectedEmployeeId = isRH ? staff.find((member) => member.id === colaborador)?.id : undefined;
    const { calculation, error } = await getHourBank(profile, month, today, selectedEmployeeId);
    return (
      <ModulePage module={module} profile={profile} staff={[]}>
        <LiveHourBankScreen
          role={profile.role}
          month={month}
          today={today}
          calculation={calculation}
          members={members}
          selectedEmployeeId={selectedEmployeeId}
          error={error}
        />
      </ModulePage>
    );
  }

  if (module.slug === "ponto" || module.slug === "meu-ponto") {
    const staff = profile.role === "rh"
      ? (await getStaffDirectory()).filter((member) => member.role === "colaborador")
      : undefined;
    const selectedEmployeeId = staff?.find((member) => member.id === colaborador)?.id;
    const { month } = getShiftPeriod(mes);
    const { punches, error } = await getAttendanceData(profile, month, selectedEmployeeId);

    return (
      <ModulePage module={module} profile={profile} staff={staff ?? []}>
        <ImportedAttendanceScreen
          month={month}
          unitId={profile.unitId}
          punches={punches}
          error={error}
          staff={staff}
          selectedEmployeeId={selectedEmployeeId}
        />
      </ModulePage>
    );
  }

  const managesShifts = module.slug === "escalas";
  const staff = managesShifts ? await getStaffDirectory() : [];

  if (!managesShifts && module.slug !== "minha-escala") {
    return <ModulePage module={module} profile={profile} staff={staff} query={query} />;
  }

  const members = staff.filter((member) => member.role === "colaborador");
  const selectedEmployeeId = managesShifts
    ? members.find((member) => member.id === colaborador)?.id
    : profile.id;
  const { month, today } = getShiftPeriod(mes);
  const { shifts, loadError } = await getShifts(profile, month, selectedEmployeeId);

  return (
    <ModulePage module={module} profile={profile} staff={staff}>
      <ShiftScreen
        mode={profile.role}
        month={month}
        today={today}
        shifts={shifts}
        loadError={loadError}
        members={managesShifts ? members : undefined}
        selectedEmployeeId={selectedEmployeeId}
        saveAction={managesShifts ? saveShift.bind(null, profile.unitId) : undefined}
        cancelAction={managesShifts ? cancelShift.bind(null, profile.unitId) : undefined}
      />
    </ModulePage>
  );
}
