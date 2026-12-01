import Link from "next/link";
import { ArrowUpRight, CalendarRange, UserRound } from "lucide-react";
import { moduleHref } from "@/features/dashboard/modules";
import type { Profile } from "@/lib/auth/profile";
import layout from "./module-page.module.css";
import styles from "./people.module.css";

export function SelfProfile({ profile, preview = false }: { profile: Profile; preview?: boolean }) {
  return (
    <section className={layout.panel} aria-labelledby="profile-details">
      <div className={layout.emblem}><UserRound aria-hidden="true" size={23} /></div>
      <h2 id="profile-details">Seu perfil no RE-HUMAN</h2>
      <dl className={`${styles.facts} ${styles.selfFacts}`}>
        <div><dt>Nome</dt><dd>{profile.fullName}</dd></div>
        <div><dt>Unidade</dt><dd>{profile.unitName}</dd></div>
        <div><dt>Perfil de acesso</dt><dd>{profile.role === "rh" ? "RH" : "Colaborador"}</dd></div>
        <div><dt>Situação</dt><dd><span className={styles.status} data-active="true">Ativo</span></dd></div>
      </dl>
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
