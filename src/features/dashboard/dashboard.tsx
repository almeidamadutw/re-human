import { Suspense } from "react";
import { hasSupportBeta } from "@/lib/auth/support-beta";
import { ArrowUpRight, MapPin } from "lucide-react";
import Link from "next/link";
import type { UnitOption } from "@/lib/auth/profile";
import { selectRhUnit } from "@/lib/auth/unit-actions";
import { formatRequestEvent } from "@/features/requests/types";
import type { DashboardActivity, DashboardUnitPending } from "./activity";
import { DashboardHeader } from "./header";
import { getModules, moduleHref } from "./modules";
import type { DashboardModule, Role } from "./modules";
import { UnitSelector } from "./unit-selector";
import styles from "./dashboard.module.css";

type DashboardProps = {
  role: Role;
  name: string;
  preview?: boolean;
  supportBeta?: boolean;
  subject?: string;
  unit?: string;
  unitId?: string;
  unitOptions?: UnitOption[];
  hubHref?: string;
  signOutAction?: () => Promise<void>;
  activity?: DashboardActivity;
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

function UnitPending({ units, preview }: { units: DashboardUnitPending[]; preview: boolean }) {
  return (
    <section className={styles.section} id="pendencias" aria-labelledby="pendencias-title">
      <h2 id="pendencias-title">Pendências das unidades</h2>
      <div className={styles.pendingUnits}>
        {units.map(({ id, name, items, incomplete }) => (
          <section className={styles.pendingUnit} key={id} aria-labelledby={`pendencias-${id}`}>
            <header className={styles.pendingHeading}>
              <h3 id={`pendencias-${id}`}>{name}</h3>
              {(!incomplete || items.length > 0) && <span>{items.length} {items.length === 1 ? "pendência" : "pendências"}</span>}
            </header>
            {incomplete && <p role="status">Parte das pendências está indisponível. Atualize a página para tentar novamente.</p>}
            {items.length === 0 && !incomplete && <p>Nenhuma pendência aguardando análise.</p>}
            {items.length > 0 && (
              <ul className={styles.pendingList}>
                {items.map((item) => {
                  const content = (
                    <>
                      <span className={styles.pendingCopy}>
                        <strong>{item.title}</strong>
                        <span>{item.employeeName} · {item.detail}</span>
                        <time dateTime={item.at}>Recebido em {formatRequestEvent(item.at)}</time>
                      </span>
                      <ArrowUpRight aria-hidden="true" size={17} />
                    </>
                  );
                  return (
                    <li key={`${item.module}-${item.id}`}>
                      {preview ? (
                        <Link className={styles.pendingLink}
                          href={`${moduleHref(item.module, "rh", true)}#solicitacao-${encodeURIComponent(item.id)}`}>
                          {content}
                        </Link>
                      ) : (
                        <form action={selectRhUnit}>
                          <input type="hidden" name="unitId" value={id} />
                          <input type="hidden" name="module" value={item.module} />
                          <input type="hidden" name="itemId" value={item.id} />
                          {item.employeeRecordId && <input type="hidden" name="employeeRecordId" value={item.employeeRecordId} />}
                          <button type="submit" className={styles.pendingLink}>{content}</button>
                        </form>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ))}
      </div>
    </section>
  );
}

async function SupportBetaLink({ subject }: { subject: string }) {
  return await hasSupportBeta(subject) ? (
    <div className={styles.previewBar}>
      <span className={styles.previewText}>Suporte · Teste com dados fictícios</span>
      <Link href="/demo?perfil=rh" prefetch={false} className={styles.betaLink}>Modo beta</Link>
    </div>
  ) : null;
}

export function Dashboard({ subject, supportBeta, role, name, preview = false, unit, unitId, unitOptions, hubHref, signOutAction, activity }: DashboardProps) {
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
      <DashboardHeader
        homeHref={homeHref}
        preview={preview}
        supportBeta={supportBeta}
        hubHref={hubHref}
        signOutAction={signOutAction}
        pendingHref={activity?.pending?.length ? `${homeHref}#pendencias` : undefined}
        notices={activity?.notices}
        noticesIncomplete={activity?.noticesIncomplete}
      />
      <main className={styles.main} id="conteudo" tabIndex={-1}>
        {subject && !preview && <Suspense fallback={null}><SupportBetaLink subject={subject} /></Suspense>}
        {preview && (
          <div className={styles.previewBar}>
            <span className={styles.previewText}>{supportBeta ? "Modo beta · Dados fictícios" : "Demonstração"}</span>
            {supportBeta && <Link href="/painel" prefetch={false} className={styles.betaLink}>Sair do modo beta</Link>}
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

        {role === "rh" && activity?.pending && <UnitPending units={activity.pending} preview={preview} />}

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
