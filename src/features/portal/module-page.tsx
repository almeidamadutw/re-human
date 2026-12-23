import Link from "next/link";
import { ArrowLeft, Layers3 } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { AttendanceScreen } from "@/features/attendance/attendance-screen";
import type { DashboardModule } from "@/features/dashboard/modules";
import { UnitSelector } from "@/features/dashboard/unit-selector";
import { HourBankScreen } from "@/features/hour-bank/hour-bank-screen";
import { DemoRequestScreen } from "@/features/requests/request-screen";
import { isRequestDate, isRequestIntent } from "@/features/requests/types";
import { getShiftPeriod } from "@/features/shifts/validation";
import { isEmbeddedHubSession } from "@/lib/auth/hub";
import { hubUrl } from "@/lib/auth/hub-config";
import { HubLink } from "@/features/dashboard/hub-links";
import type { Profile, StaffMember } from "@/lib/auth/profile";
import { StaffDirectory } from "./staff-directory";
import { SelfProfile } from "./self-profile";
import styles from "./module-page.module.css";

type Props = {
  module: DashboardModule;
  profile: Profile;
  staff: StaffMember[];
  preview?: boolean;
  children?: ReactNode;
  query?: { mes?: string | string[]; tipo?: string | string[]; data?: string | string[] };
};

function ModuleContent({ module, profile, staff, preview = false, query }: Omit<Props, "children">) {
  const { role } = profile;

  switch (module.slug) {
    case "colaboradores":
      return <StaffDirectory staff={staff} preview={preview} unitName={profile.unitName} />;
    case "meus-dados":
      return <SelfProfile profile={profile} preview={preview} />;
    case "ponto":
    case "meu-ponto":
      return preview && <AttendanceScreen role={role} month={getShiftPeriod(query?.mes).month} />;
    case "banco-de-horas":
    case "meu-banco-de-horas":
      return <HourBankScreen role={role} month={getShiftPeriod(query?.mes).month} preview={preview} />;
    case "aprovacoes":
    case "minhas-solicitacoes": {
      const intent = isRequestIntent(query?.tipo) ? query.tipo : undefined;
      const date = isRequestDate(query?.data) ? query.data : undefined;
      return preview && <DemoRequestScreen key={role} role={role} intent={intent} date={date} />;
    }
    default:
      return (
        <section className={styles.panel} aria-labelledby="module-status">
          <div className={styles.emblem}><Layers3 aria-hidden="true" size={23} /></div>
          <h2 id="module-status">Módulo em preparação</h2>
          <p>As ações e os registros serão liberados em uma próxima etapa.</p>
        </section>
      );
  }
}

export async function ModulePage({ children, ...props }: Props) {
  const { module, profile, preview } = props;
  const showHubLink = !preview && !(await isEmbeddedHubSession());
  const home = preview ? `/demo?perfil=${profile.role}` : "/painel";
  const units = !preview && profile.role === "rh" ? profile.unitOptions : undefined;

  return (
    <main className={styles.shell}>
      <div className={styles.top}>
        <Link href={home} className={styles.back}><ArrowLeft size={18} /> Início</Link>
        {preview && <span className={styles.tag}>Demonstração · dados fictícios</span>}
        {units && units.length > 1 && <UnitSelector activeUnitId={profile.unitId} units={units} module={module.slug} />}
        {showHubLink && <HubLink href={hubUrl("/espaco/").href} className={styles.back}>Voltar ao Hub</HubLink>}
      </div>
      <header className={styles.heading}>
        <p>{profile.unitName} <span aria-hidden="true">/</span> {profile.role === "rh" ? "Gestão de RH" : "Meu RH"}</p>
        <h1>{module.title}</h1>
        <p>{module.description}</p>
      </header>
      <Fragment key={profile.unitId}>
        {children ?? <ModuleContent {...props} />}
      </Fragment>
    </main>
  );
}
