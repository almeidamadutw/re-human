import Link from "next/link";
import { ArrowUpRight, BriefcaseBusiness, CalendarRange, UserRound } from "lucide-react";
import { moduleHref } from "@/features/dashboard/modules";
import { formatAdmissionDate, formatWeeklyLoad, type EmployeeFields } from "@/features/employees/types";
import type { Profile } from "@/lib/auth/profile";
import layout from "./module-page.module.css";
import styles from "./people.module.css";

type Props = { profile: Profile; preview?: boolean; employee?: EmployeeFields; loadError?: string };

export function SelfProfile({ profile, preview = false, employee, loadError }: Props) {
  return (
    <section className={layout.panel} aria-labelledby="profile-details">
      <div className={layout.emblem}><UserRound aria-hidden="true" size={23} /></div>
      <h2 id="profile-details">Seu perfil no RE-HUMAN</h2>
      <dl className={`${styles.facts} ${styles.selfFacts}`}>
        <div><dt>Nome</dt><dd>{employee?.fullName ?? profile.fullName}</dd></div>
        <div><dt>Unidade</dt><dd>{profile.unitName}</dd></div>
        <div><dt>Perfil de acesso</dt><dd>{profile.role === "rh" ? "RH" : "Colaborador"}</dd></div>
        <div><dt>{employee ? "Situação do acesso" : "Situação"}</dt><dd><span className={styles.status} data-active="true">Ativo</span></dd></div>
        {employee && (
          <>
            {employee.jobTitle && <div><dt>Cargo</dt><dd>{employee.jobTitle}</dd></div>}
            {employee.department && <div><dt>Setor</dt><dd>{employee.department}</dd></div>}
            {employee.admissionDate && <div><dt>Admissão</dt><dd><time dateTime={employee.admissionDate}>{formatAdmissionDate(employee.admissionDate)}</time></dd></div>}
            {employee.employmentType && <div><dt>Vínculo</dt><dd>{employee.employmentType}</dd></div>}
            {employee.supervisorName && <div><dt>Gestor responsável</dt><dd>{employee.supervisorName}</dd></div>}
            {employee.weeklyMinutes !== null && <div><dt>Carga horária semanal</dt><dd>{formatWeeklyLoad(employee.weeklyMinutes)}</dd></div>}
            <div><dt>Situação cadastral</dt><dd><span className={styles.status} data-active={employee.active}>{employee.active ? "Ativo" : "Inativo"}</span></dd></div>
          </>
        )}
      </dl>
      {loadError && <p className={styles.empty} role="alert">{loadError}</p>}
      {profile.role === "colaborador" && !preview && (
        <Link className={styles.action} href="/painel/minha-admissao" prefetch={false}>Minha admissão <ArrowUpRight aria-hidden="true" size={16} /></Link>
      )}
      {profile.role === "colaborador" && employee && !preview && (
        <Link className={styles.action} href="/painel/meus-dados/empresa" prefetch={false}>
          <BriefcaseBusiness aria-hidden="true" size={17} />
          Dados da empresa
          <ArrowUpRight aria-hidden="true" size={16} />
        </Link>
      )}
      {profile.role === "colaborador" && (
        <Link
          className={styles.action}
          href={moduleHref("minha-escala", profile.role, preview)}
        >
          <CalendarRange aria-hidden="true" size={17} />
          Minha escala
          <ArrowUpRight aria-hidden="true" size={16} />
        </Link>
      )}
    </section>
  );
}
