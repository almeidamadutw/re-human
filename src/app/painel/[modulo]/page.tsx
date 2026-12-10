import { notFound } from "next/navigation";
import { getAttendanceData } from "@/features/attendance/data";
import { ImportedAttendanceScreen } from "@/features/attendance/imported-attendance-screen";
import { getModule } from "@/features/dashboard/modules";
import { ModulePage } from "@/features/portal/module-page";
import { createRequest, decideRequest } from "@/features/requests/actions";
import { getRequests } from "@/features/requests/data";
import { LiveRequestScreen } from "@/features/requests/request-screen";
import { isRequestDate, isRequestIntent } from "@/features/requests/types";
import { cancelShift, saveShift } from "@/features/shifts/actions";
import { getShifts } from "@/features/shifts/data";
import { ShiftScreen } from "@/features/shifts/shift-screen";
import { getShiftPeriod } from "@/features/shifts/validation";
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
  const staff = module.slug === "colaboradores" || managesShifts ? await getStaffDirectory() : [];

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
