"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import { BalanceSummary } from "./balance-summary";
import { dateLabel, formatMinutes, monthLabel, summarizeLedger, type LedgerEntry, type LedgerMember } from "./ledger";
import styles from "./hour-bank.module.css";

type Props = {
  role: "rh" | "colaborador";
  month: string;
  members: LedgerMember[];
  months: string[];
  entries: LedgerEntry[];
};

export function DemoHourBank({ role, month, members, months, entries }: Props) {
  const [selectedMonth, setSelectedMonth] = useState(month);
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const isRh = role === "rh";
  const selectedMembers = selectedMemberId ? members.filter((member) => member.id === selectedMemberId) : members;
  const summary = summarizeLedger(selectedMonth, selectedMembers, entries);

  return (
    <>
      <div className={styles.filters} role="group" aria-label="Filtros do banco de horas">
        <label className={styles.field}>
          Mês
          <select value={selectedMonth} onChange={(event) => setSelectedMonth(event.target.value)}>
            {[...months].reverse().map((item) => <option key={item} value={item}>{monthLabel(item)}</option>)}
          </select>
        </label>
        {isRh && (
          <label className={styles.field}>
            Colaborador
            <select value={selectedMemberId} onChange={(event) => setSelectedMemberId(event.target.value)}>
              <option value="">Toda a equipe</option>
              {members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select>
          </label>
        )}
      </div>

      <BalanceSummary balances={summary} />

      <section className={styles.panel} aria-labelledby="hour-bank-ledger">
        <div className={styles.heading}>
          <div>
            <h2 id="hour-bank-ledger">Extrato do mês</h2>
            <p>{monthLabel(selectedMonth)}{isRh && <> · {selectedMemberId ? selectedMembers[0]?.name : "Toda a equipe"}</>}</p>
          </div>
          <span className={styles.badge}>{summary.movements.length} lançamentos</span>
        </div>
        <ul className={styles.entries}>
          {summary.movements.map((entry) => {
            const isCredit = entry.minutes > 0;
            const Icon = isCredit ? ArrowUpRight : ArrowDownLeft;
            const member = isRh ? members.find((item) => item.id === entry.employeeId) : undefined;
            return (
              <li className={styles.entry} key={`${entry.employeeId}-${entry.date}-${entry.label}`}>
                <span className={isCredit ? styles.creditIcon : styles.debitIcon}><Icon size={18} aria-hidden="true" /></span>
                <div className={styles.entryText}>
                  <strong>{entry.label}</strong>
                  <p><time dateTime={entry.date}>{dateLabel(entry.date)}</time>{member && <> · {member.name}</>}</p>
                </div>
                <span className={isCredit ? styles.credit : styles.debit}>{formatMinutes(entry.minutes)}</span>
              </li>
            );
          })}
        </ul>
      </section>

      {!isRh && (
        <Link href="/demo/minhas-solicitacoes?perfil=colaborador&tipo=compensacao" className={styles.action}>
          Solicitar compensação <ArrowRight size={17} aria-hidden="true" />
        </Link>
      )}
    </>
  );
}
