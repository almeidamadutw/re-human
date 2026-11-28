import Link from "next/link";
import { ArrowLeft, CalendarClock, Fingerprint, Layers3 } from "lucide-react";
import type { DashboardModule } from "@/features/dashboard/modules";
import type { Profile, StaffMember } from "@/lib/auth/profile";
import { StaffDirectory } from "./staff-directory";
import styles from "./module-page.module.css";

type Props = {
  module: DashboardModule;
  profile: Profile;
  staff: StaffMember[];
  preview?: boolean;
};

export function ModulePage({ module, profile, staff, preview }: Props) {
  const home = preview ? `/demo?perfil=${profile.role}` : "/painel";

  return (
    <main className={styles.shell}>
      <div className={styles.top}>
        <Link href={home} className={styles.back}><ArrowLeft size={18} /> Início</Link>
        {preview && <span className={styles.tag}>Demonstração · dados fictícios</span>}
      </div>
      <header className={styles.heading}>
        <p>{profile.unitName} <span aria-hidden="true">/</span> {profile.role === "rh" ? "Gestão de RH" : "Meu RH"}</p>
        <h1>{module.title}</h1>
        <p>{module.description}</p>
      </header>
      {module.slug === "colaboradores" ? (
        <StaffDirectory staff={staff} />
      ) : module.slug === "meus-dados" ? (
        <section className={styles.panel} aria-labelledby="profile-details">
          <div className={styles.emblem}><Fingerprint aria-hidden="true" size={23} /></div>
          <h2 id="profile-details">Seu perfil no RE-HUMAN</h2>
          <dl className={styles.details}>
            <div><dt>Nome</dt><dd>{profile.fullName}</dd></div>
            <div><dt>Unidade</dt><dd>{profile.unitName}</dd></div>
            <div><dt>Perfil de acesso</dt><dd>Colaborador</dd></div>
          </dl>
        </section>
      ) : (
        <section className={styles.panel} aria-labelledby="module-status">
          <div className={styles.emblem}>
            {module.slug.includes("ponto") ? <CalendarClock aria-hidden="true" size={23} /> : <Layers3 aria-hidden="true" size={23} />}
          </div>
          <h2 id="module-status">Módulo em preparação</h2>
          <p>
            {module.slug.includes("ponto")
              ? "A consulta de marcações e os pedidos de correção serão liberados após a definição da integração de ponto."
              : "Esta área já tem um lugar no painel. As ações e os registros serão liberados em uma próxima etapa."}
          </p>
        </section>
      )}
    </main>
  );
}
