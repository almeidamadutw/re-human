"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import type { StaffMember } from "@/lib/auth/profile";
import styles from "./module-page.module.css";

function normalize(value: string) {
  return value.trim().normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");
}

export function StaffDirectory({ staff }: { staff: StaffMember[] }) {
  const [search, setSearch] = useState("");
  const term = normalize(search);
  const results = staff.filter((member) => normalize(member.fullName).includes(term));

  return (
    <section className={styles.panel} aria-labelledby="directory">
      <h2 id="directory">Pessoas da unidade</h2>
      <label className={styles.search}>
        <span>Buscar por nome</span>
        <span className={styles.searchField}>
          <Search aria-hidden="true" size={17} />
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Digite um nome" />
        </span>
      </label>
      <p className={styles.result} aria-live="polite">{results.length} {results.length === 1 ? "pessoa" : "pessoas"}</p>
      {results.length > 0 ? (
        <ul className={styles.people}>
          {results.map((member) => (
            <li key={member.id}>
              <div><strong>{member.fullName}</strong><span>{member.role === "rh" ? "RH" : "Colaborador"}</span></div>
              <span className={styles.state} data-active={member.active}>{member.active ? "Ativo" : "Inativo"}</span>
            </li>
          ))}
        </ul>
      ) : <p>{staff.length ? "Nenhuma pessoa corresponde à busca." : "Ainda não há perfis nesta unidade."}</p>}
    </section>
  );
}
