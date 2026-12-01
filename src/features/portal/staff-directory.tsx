"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarRange, ChevronDown, Search } from "lucide-react";
import { moduleHref } from "@/features/dashboard/modules";
import type { StaffMember } from "@/lib/auth/profile";
import layout from "./module-page.module.css";
import styles from "./people.module.css";

type StaffDirectoryProps = {
  staff: StaffMember[];
  preview?: boolean;
  unitName?: string;
};

type StaffStatus = "all" | "active" | "inactive";

function normalize(value: string) {
  return value.trim().normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");
}

export function StaffDirectory({ staff, preview = false, unitName }: StaffDirectoryProps) {
  const directoryId = useId();
  const searchId = `${directoryId}-search`;
  const statusId = `${directoryId}-status`;
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StaffStatus>("all");
  const term = normalize(search);
  const scheduleUrl = moduleHref("escalas", "rh", preview);
  const connector = preview ? "&" : "?";
  const results = staff.filter((member) =>
    (status === "all" || member.active === (status === "active")) &&
    normalize(member.fullName).includes(term),
  );

  return (
    <section className={layout.panel} aria-labelledby={directoryId}>
      <h2 id={directoryId}>Pessoas da unidade</h2>
      <div className={styles.filters}>
        <div className={styles.field}>
          <label htmlFor={searchId}>Buscar por nome</label>
          <span className={styles.searchControl}>
            <Search aria-hidden="true" size={18} />
            <input
              id={searchId}
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Digite um nome"
            />
          </span>
        </div>
        <div className={styles.field}>
          <label htmlFor={statusId}>Situação</label>
          <select
            id={statusId}
            value={status}
            onChange={(event) => setStatus(event.target.value as StaffStatus)}
          >
            <option value="all">Todas</option>
            <option value="active">Ativos</option>
            <option value="inactive">Inativos</option>
          </select>
        </div>
      </div>
      <p className={styles.result} role="status">
        {results.length} {results.length === 1 ? "pessoa encontrada" : "pessoas encontradas"}
      </p>
      {results.length > 0 ? (
        <ul className={styles.people} role="list">
          {results.map((member) => {
            const roleLabel = member.role === "rh" ? "RH" : "Colaborador";
            const statusLabel = member.active ? "Ativo" : "Inativo";
            return (
              <li key={member.id}>
                <details className={styles.person} name={directoryId}>
                  <summary className={styles.personSummary}>
                    <span className={styles.personName}>
                      <strong>{member.fullName}</strong>
                      <span>{roleLabel}</span>
                    </span>
                    <span className={styles.status} data-active={member.active}>{statusLabel}</span>
                    <ChevronDown className={styles.disclosureIcon} aria-hidden="true" size={18} />
                  </summary>
                  <div className={styles.personDetails}>
                    <dl className={styles.facts}>
                      <div><dt>Nome</dt><dd>{member.fullName}</dd></div>
                      {unitName && <div><dt>Unidade</dt><dd>{unitName}</dd></div>}
                      <div><dt>Perfil de acesso</dt><dd>{roleLabel}</dd></div>
                      <div><dt>Situação</dt><dd>{statusLabel}</dd></div>
                    </dl>
                    {member.active && member.role === "colaborador" && (
                      <Link
                        className={styles.action}
                        href={`${scheduleUrl}${connector}colaborador=${encodeURIComponent(member.id)}`}
                      >
                        <CalendarRange aria-hidden="true" size={17} />
                        Ver escala
                        <ArrowUpRight aria-hidden="true" size={16} />
                      </Link>
                    )}
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={styles.empty}>
          {staff.length ? "Nenhuma pessoa corresponde aos filtros." : "Ainda não há perfis nesta unidade."}
        </p>
      )}
    </section>
  );
}
