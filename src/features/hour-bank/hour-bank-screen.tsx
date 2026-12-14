import Link from "next/link";
import { ArrowRight, ClipboardList, TriangleAlert } from "lucide-react";
import { BalanceSummary } from "./balance-summary";
import type { HourBankCalculation, HourBankDay, HourBankIssue } from "./calculation";
import { DemoHourBank } from "./demo-hour-bank";
import { getDemoLedger } from "./demo-ledger";
import { dateLabel, formatMinutes, monthLabel, summarizeLedger, type LedgerEntry } from "./ledger";
import styles from "./hour-bank.module.css";

type Props = { role: "rh" | "colaborador"; month: string; preview: boolean };

type Member = { id: string; name: string };

type LiveProps = {
  role: Props["role"];
  month: string;
  today: string;
  calculation?: HourBankCalculation;
  members: Member[];
  selectedEmployeeId?: string;
  error?: string;
};

export function HourBankScreen({ role, month, preview }: Props) {
  if (!preview) return null;
  return (
    <div className={styles.screen}>
      <p className={styles.demoNote}>Saldo e lançamentos fictícios para demonstração.</p>
      <DemoHourBank key={`${month}-${role}`} role={role} month={month} {...getDemoLedger(month, role)} />
    </div>
  );
}

function duration(minutes: number) {
  return formatMinutes(minutes).replace(/^\+/, "");
}

function bankFiltersHref(month: string, employeeId: string) {
  return `?mes=${month}&colaborador=${encodeURIComponent(employeeId)}`;
}

function BankFilters({ role, month, members, selectedEmployeeId }: Pick<LiveProps, "role" | "month" | "members" | "selectedEmployeeId">) {
  return (
    <form className={styles.filters} method="get" aria-label="Filtros do banco de horas">
      <label className={styles.field}>
        Mês
        <input name="mes" type="month" key={month} defaultValue={month} min="2000-01" max="2099-12" required />
      </label>
      {role === "rh" && (
        <label className={styles.field}>
          Colaborador
          <select name="colaborador" key={selectedEmployeeId ?? ""} defaultValue={selectedEmployeeId ?? ""}>
            <option value="">Toda a equipe</option>
            {members.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      )}
      <button className={styles.filterButton} type="submit">Exibir mês</button>
    </form>
  );
}

function TeamBalances({ month, members, entries, confirmedEmployees }: {
  month: string;
  members: Member[];
  entries: LedgerEntry[];
  confirmedEmployees: Set<string>;
}) {
  const byEmployee = new Map<string, LedgerEntry[]>();
  for (const entry of entries) {
    const personEntries = byEmployee.get(entry.employeeId) ?? [];
    personEntries.push(entry);
    byEmployee.set(entry.employeeId, personEntries);
  }

  return (
    <section className={styles.panel} aria-labelledby="team-balances">
      <div className={styles.heading}>
        <h2 id="team-balances">Saldo por colaborador</h2>
      </div>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr><th scope="col">Colaborador</th><th scope="col">Anterior</th><th scope="col">Créditos</th><th scope="col">Débitos</th><th scope="col">Apurado</th></tr>
          </thead>
          <tbody>
            {members.map((member) => {
              const { previous, credits, debits, closing } = summarizeLedger(month, [{ ...member, openingMinutes: 0 }], byEmployee.get(member.id) ?? []);
              const hasData = confirmedEmployees.has(member.id);
              return (
                <tr key={member.id}>
                  <th scope="row"><Link href={bankFiltersHref(month, member.id)}>{member.name}</Link></th>
                  <td>{hasData ? formatMinutes(previous) : "—"}</td>
                  <td>{hasData ? formatMinutes(credits) : "—"}</td>
                  <td>{hasData ? formatMinutes(debits) : "—"}</td>
                  <td>{hasData ? formatMinutes(closing) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function issueLink(issue: HourBankIssue, isRH: boolean) {
  const month = issue.date.slice(0, 7);
  const viewMonth = `?mes=${month}`;
  const viewPerson = bankFiltersHref(month, issue.employeeId);
  if (issue.code === "legacy-adjustment" || issue.code === "conflicting-adjustment") {
    return isRH
      ? { href: `/painel/aprovacoes${issue.requestId ? `#solicitacao-${encodeURIComponent(issue.requestId)}` : ""}`, label: "Ver aprovação" }
      : { href: "/painel/minhas-solicitacoes", label: "Ver solicitações" };
  }
  if (issue.code === "missing-shift" || issue.code === "invalid-shift") {
    return isRH
      ? { href: `/painel/escalas${viewPerson}`, label: "Conferir escala" }
      : { href: `/painel/minha-escala${viewMonth}`, label: "Conferir minha escala" };
  }
  return isRH
    ? { href: `/painel/ponto${viewPerson}`, label: "Conferir ponto" }
    : { href: `/painel/minhas-solicitacoes?tipo=ajuste-ponto&data=${encodeURIComponent(issue.date)}`, label: "Solicitar ajuste" };
}

function IssuesList({ issues, names }: { issues: HourBankIssue[]; names?: Map<string, string> }) {
  return (
    <ul className={styles.issueList}>
      {issues.map((issue) => {
        const { employeeId, date, code, message, requestId } = issue;
        const link = issueLink(issue, Boolean(names));
        return (
          <li key={`${employeeId}-${date}-${code}-${requestId ?? ""}`}>
            <div>
              <strong><time dateTime={date}>{dateLabel(date)}</time>{names?.has(employeeId) && <> · {names.get(employeeId)}</>}</strong>
              <p>{message}</p>
            </div>
            <Link href={link.href} className={styles.issueLink} prefetch={false}>{link.label}</Link>
          </li>
        );
      })}
    </ul>
  );
}

function DaysList({ month, days, names }: { month: string; days: HourBankDay[]; names?: Map<string, string> }) {
  return (
    <section className={styles.panel} aria-labelledby="hour-bank-ledger">
      <div className={styles.heading}>
        <div>
          <h2 id="hour-bank-ledger">Extrato do mês</h2>
          <p>{monthLabel(month)}</p>
        </div>
        {days.length > 0 && <span className={styles.badge}>{days.length} {days.length === 1 ? "jornada apurada" : "jornadas apuradas"}</span>}
      </div>
      {days.length === 0 ? (
        <div className={styles.empty}>
          <ClipboardList size={24} aria-hidden="true" />
          <strong>Nenhuma jornada apurada neste mês.</strong>
        </div>
      ) : (
        <ul className={styles.entries}>
          {days.map((day) => {
            const { employeeId, date, expectedMinutes, workedMinutes, approvedCompensationMinutes, compensatedMinutes, minutes, adjusted, vacationApproved } = day;
            return (
              <li className={styles.day} key={`${employeeId}-${date}`}>
                <div className={styles.entryText}>
                  <strong><time dateTime={date}>{dateLabel(date)}</time>{names?.has(employeeId) && <> · {names.get(employeeId)}</>}</strong>
                  {adjusted && <p>Ajuste de ponto aplicado</p>}
                  {vacationApproved && <p>Férias aprovadas.</p>}
                </div>
                <dl className={styles.dayDetails}>
                  <div><dt>Previsto</dt><dd>{duration(expectedMinutes)}</dd></div>
                  <div><dt>Trabalhado</dt><dd>{duration(workedMinutes)}</dd></div>
                  {approvedCompensationMinutes > 0 && (
                    <div>
                      <dt>Compensação</dt>
                      <dd>{duration(compensatedMinutes)} usada</dd>
                      {approvedCompensationMinutes !== compensatedMinutes && <dd className={styles.approved}>{duration(approvedCompensationMinutes)} aprovada</dd>}
                    </div>
                  )}
                  <div>
                    <dt>Saldo do dia</dt>
                    <dd className={minutes > 0 ? styles.credit : minutes < 0 ? styles.debit : undefined}>{formatMinutes(minutes)}</dd>
                  </div>
                </dl>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function LiveHourBankScreen({ role, month, today, calculation, members, selectedEmployeeId, error }: LiveProps) {
  const isRH = role === "rh";
  const selectedMembers = selectedEmployeeId ? members.filter(({ id }) => id === selectedEmployeeId) : members;
  const names = isRH ? new Map(members.map(({ id, name }) => [id, name])) : undefined;
  const entries = calculation?.entries ?? [];
  const days = calculation?.days ?? [];
  const issues = calculation?.issues ?? [];
  const confirmedEmployees = new Set(days.map(({ employeeId }) => employeeId));
  const balances = days.length > 0 ? summarizeLedger(month, selectedMembers.map((member) => ({ ...member, openingMinutes: 0 })), entries) : undefined;
  const currentIssues = issues.filter(({ date }) => date.slice(0, 7) === month);
  const previousIssues = issues.filter(({ date }) => date.slice(0, 7) < month);

  return (
    <div className={styles.screen}>
      <BankFilters role={role} month={month} members={members} selectedEmployeeId={selectedEmployeeId} />
      {error && (
        <div className={styles.notice} role="alert">
          <TriangleAlert size={20} aria-hidden="true" />
          <p>{error}</p>
        </div>
      )}
      <BalanceSummary balances={balances} closingLabel={isRH && !selectedEmployeeId ? "Saldo apurado da equipe" : "Saldo apurado"} />
      <p className={styles.period}>
        {month === today.slice(0, 7)
          ? "A apuração deste mês considera as jornadas anteriores a hoje."
          : "A apuração considera as jornadas conferidas no sistema."}
      </p>
      {!error && isRH && !selectedEmployeeId && members.length > 0 && (
        <TeamBalances month={month} members={members} entries={entries} confirmedEmployees={confirmedEmployees} />
      )}
      {!error && (currentIssues.length > 0 || previousIssues.length > 0) && (
        <section className={styles.panel} aria-labelledby="hour-bank-review">
          <div className={styles.heading}>
            <div>
              <h2 id="hour-bank-review">Pendências de conferência</h2>
              <p>Jornadas com pendências ficam fora do saldo apurado até a conferência.</p>
            </div>
          </div>
          {currentIssues.length > 0 && <IssuesList issues={currentIssues} names={names} />}
          {previousIssues.length > 0 && (
            <details className={styles.priorIssues}>
              <summary>{previousIssues.length} {previousIssues.length === 1 ? "pendência anterior" : "pendências anteriores"} no saldo de abertura</summary>
              <IssuesList issues={previousIssues} names={names} />
            </details>
          )}
        </section>
      )}
      {!error && <DaysList month={month} days={days.filter(({ date }) => date.slice(0, 7) === month)} names={names} />}
      {!isRH && (
        <Link href="/painel/minhas-solicitacoes?tipo=compensacao" className={styles.action}>
          Solicitar compensação <ArrowRight size={17} aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
