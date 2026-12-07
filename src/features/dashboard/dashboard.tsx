import { ArrowUpRight, MapPin } from "lucide-react";
import Link from "next/link";
import type { UnitOption } from "@/lib/auth/profile";
import { DashboardHeader } from "./header";
import { getModules, moduleHref } from "./modules";
import type { DashboardModule, Role } from "./modules";
import { UnitSelector } from "./unit-selector";
import styles from "./dashboard.module.css";

type DashboardProps = {
  role: Role;
  name: string;
  preview?: boolean;
  unit?: string;
  unitId?: string;
  unitOptions?: UnitOption[];
  hubHref?: string;
  signOutAction?: () => Promise<void>;
};

function ModuleCard({ module, role, preview }: { module: DashboardModule; role: Role; preview: boolean }) {
  const Icon = module.icon;

  return (
    <li className={styles.cardItem}>
      <Link className={styles.card} href={moduleHref(module.slug, role, preview)} prefetch={preview ? undefined : false}>
        <span className={styles.cardIcon} data-tone={module.tone}><Icon aria-hidden size={24} strokeWidth={1.8} /></span>
        <div className={styles.cardCopy}>
          <h3 className={styles.cardTitle}>{module.title}</h3>
          <p className={styles.cardDescription}>{module.description}</p>
        </div>
        <ArrowUpRight aria-hidden className={styles.cardArrow} size={17} strokeWidth={1.8} />
      </Link>
    </li>
  );
}

export function Dashboard({ role, name, preview = false, unit, unitId, unitOptions, hubHref, signOutAction }: DashboardProps) {
  const modules = getModules(role);
  const homeHref = preview ? `/demo?perfil=${role}` : "/painel";
  const firstName = name.trim().split(/\s+/, 1)[0];
  const roleLabel = role === "rh" ? "Recursos Humanos" : "Portal do colaborador";
  const unitSelector = !preview && role === "rh" && unitId && unitOptions && unitOptions.length > 1
    ? <UnitSelector activeUnitId={unitId} units={unitOptions} />
    : null;

  return (
    <div className={styles.dashboard}>
      <a className={styles.skipLink} href="#conteudo">Ir para o conteúdo</a>
      <DashboardHeader homeHref={homeHref} preview={preview} hubHref={hubHref} signOutAction={signOutAction} />
      <main className={styles.main} id="conteudo" tabIndex={-1}>
        {preview && (
          <div className={styles.previewBar}>
            <span className={styles.previewText}>Demonstração</span>
            <nav aria-label="Perfil da demonstração" className={styles.previewSwitch}>
              <Link aria-current={role === "rh" ? "page" : undefined} href="/demo?perfil=rh">RH</Link>
              <Link aria-current={role === "colaborador" ? "page" : undefined} href="/demo?perfil=colaborador">Colaborador</Link>
            </nav>
          </div>
        )}

        <section className={styles.hero} data-unit-selector={Boolean(unitSelector)} aria-labelledby="dashboard-title">
          <div className={styles.heroCopy}>
            <span className={styles.roleLabel}>{roleLabel}</span>
            <h1 id="dashboard-title">{firstName ? `Olá, ${firstName}!` : "Olá!"}</h1>
            <p>{role === "rh" ? "Acompanhe a equipe e os processos de RH." : "Acesse seus horários, documentos e solicitações."}</p>
          </div>
          {unitSelector ?? (unit && <span className={styles.unit}><MapPin aria-hidden size={15} />{unit}</span>)}
        </section>

        <section aria-labelledby="atalhos-title" className={styles.section} id="areas">
          <h2 id="atalhos-title">Acesso rápido</h2>
          <ul className={styles.grid} role="list">
            {modules.slice(0, 3).map((module) => <ModuleCard key={module.slug} module={module} role={role} preview={preview} />)}
          </ul>
        </section>

        <section aria-labelledby="areas-title" className={styles.section}>
          <h2 id="areas-title">Outras áreas</h2>
          <ul className={styles.grid} role="list">
            {modules.slice(3).map((module) => <ModuleCard key={module.slug} module={module} role={role} preview={preview} />)}
          </ul>
        </section>
      </main>
    </div>
  );
}
