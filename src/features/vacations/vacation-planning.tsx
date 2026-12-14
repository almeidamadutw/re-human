"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { formatRequestDay, formatRequestEvent, isRequestDate } from "@/features/requests/types";
import layout from "@/features/portal/module-page.module.css";
import common from "@/features/requests/request-screen.module.css";
import { calculateVacationBalance, sectorKey, vacationMonthDays } from "./planning";
import { maxVacationBalanceDays, maxVacationNote, vacationStatuses, type VacationBalanceEntry, type VacationBalanceInput, type VacationEmployee, type VacationEntry, type VacationResult } from "./types";
import styles from "./vacation-screen.module.css";

type SaveBalance = (input: VacationBalanceInput) => Promise<VacationResult>;
type Mutation = (result: VacationResult) => void;

function BalanceNumbers({ balance, entries, today }: { balance?: VacationBalanceEntry; entries: VacationEntry[]; today: string }) {
  if (!balance) return <p className={common.empty}>O saldo de férias ainda depende de um lançamento do RH.</p>;
  const { availableDays, scheduledDays, usedDays } = calculateVacationBalance(balance, entries, today);
  return (
    <>
      <p>
        Saldo inicial de {balance.openingDays} dias em <time dateTime={balance.referenceDate}>{formatRequestDay(balance.referenceDate)}</time>
        {balance.periodEnd && <> até <time dateTime={balance.periodEnd}>{formatRequestDay(balance.periodEnd)}</time></>}.
      </p>
      <dl className={styles.balanceNumbers}>
        <div><dt>Disponíveis</dt><dd>{availableDays} dias</dd></div>
        <div><dt>Programados</dt><dd>{scheduledDays} dias</dd></div>
        <div><dt>Utilizados</dt><dd>{usedDays} dias</dd></div>
      </dl>
      {availableDays < 0 && <p className={common.storageError}>Os períodos aprovados ultrapassam o saldo registrado.</p>}
      {balance.note && <p className={common.reason}>{balance.note}</p>}
      <p className={styles.balanceAudit}>Atualizado por {balance.updatedByName} em {formatRequestEvent(balance.updatedAt)}.</p>
    </>
  );
}

function BalanceForm({ employeeId, balance, today, disabled, onSave, onResult }: {
  employeeId: string; balance?: VacationBalanceEntry; today: string; disabled: boolean; onSave: SaveBalance; onResult: Mutation;
}) {
  const id = useId();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || pending.current) return;
    const fields = new FormData(event.currentTarget);
    const referenceDate = String(fields.get("referenceDate") ?? "");
    const end = String(fields.get("periodEnd") ?? "");
    const days = String(fields.get("openingDays") ?? "");
    const openingDays = Number(days);
    const note = String(fields.get("balanceNote") ?? "").trim();
    if (!isRequestDate(referenceDate) || (end && (!isRequestDate(end) || end < referenceDate)) ||
      !/^\d+$/.test(days) || openingDays > maxVacationBalanceDays || note.length > maxVacationNote) {
      setError("Confira a data de referência, o fim do período e os dias de saldo.");
      return;
    }

    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await onSave({
        employeeId, referenceDate, openingDays, periodEnd: end || null, note, updatedAt: balance?.updatedAt ?? null,
      });
      if (!result.ok && !result.refresh) setError(result.message);
      onResult(result);
    } catch {
      setError("Não foi possível salvar o saldo. Tente novamente.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <form className={common.form} method="post" onSubmit={submit}>
      <fieldset className={common.fields} disabled={busy || disabled}>
        <div className={common.columns}>
          <div className={common.field}>
            <label htmlFor={`${id}-reference`}>Data de referência</label>
            <input id={`${id}-reference`} type="date" name="referenceDate" required min="2000-01-01" max="2099-12-31" defaultValue={balance?.referenceDate ?? today} />
          </div>
          <div className={common.field}>
            <label htmlFor={`${id}-end`}>Fim do período <span>(opcional)</span></label>
            <input id={`${id}-end`} type="date" name="periodEnd" min="2000-01-01" max="2099-12-31" defaultValue={balance?.periodEnd ?? ""} />
          </div>
          <div className={common.field}>
            <label htmlFor={`${id}-days`}>Dias de saldo</label>
            <input id={`${id}-days`} type="number" name="openingDays" required min="0" max={maxVacationBalanceDays} step="1" defaultValue={balance?.openingDays ?? ""} />
          </div>
        </div>
        <div className={common.field}>
          <label htmlFor={`${id}-note`}>Observação no saldo <span>(visível ao colaborador)</span></label>
          <textarea id={`${id}-note`} name="balanceNote" rows={2} maxLength={maxVacationNote} defaultValue={balance?.note ?? ""} />
        </div>
        {error && <p className={common.storageError} role="alert">{error}</p>}
        <button className={common.primary} type="submit">{busy ? "Salvando…" : "Salvar saldo"}</button>
      </fieldset>
    </form>
  );
}

export function VacationBalances({ entries, balances, employees, ownRecordId, today, onSave, disabled, onResult }: {
  entries: VacationEntry[]; balances: VacationBalanceEntry[]; employees: VacationEmployee[]; ownRecordId?: string;
  today: string; onSave?: SaveBalance; disabled: boolean; onResult: Mutation;
}) {
  const id = useId();
  const [selectedEmployee, setSelectedEmployee] = useState("");
  const employeeId = onSave ? selectedEmployee : ownRecordId ?? balances[0]?.employeeId;
  const balance = balances.find((entry) => entry.employeeId === employeeId);

  return (
    <section className={layout.panel} aria-labelledby={`${id}-balance`}>
      <h2 id={`${id}-balance`}>Saldo de férias</h2>
      {onSave && (
        <div className={common.field}>
          <label htmlFor={`${id}-employee`}>Colaborador do saldo</label>
          <select id={`${id}-employee`} value={selectedEmployee} onChange={(event) => setSelectedEmployee(event.target.value)} disabled={disabled}>
            <option value="">Selecione um colaborador</option>
            {employees.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </div>
      )}
      {(!onSave || employeeId) && <BalanceNumbers balance={balance} entries={entries} today={today} />}
      {onSave && employeeId && (
        <>
          <p>Informe o saldo inicial em dias corridos na data de referência. Os períodos aprovados a partir dessa data entram na apuração.</p>
          <BalanceForm key={`${employeeId}:${balance?.updatedAt ?? ""}`} employeeId={employeeId} balance={balance} today={today} disabled={disabled} onSave={onSave} onResult={onResult} />
        </>
      )}
    </section>
  );
}

const weekdays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

function hasSectorOverlap(entries: VacationEntry[]) {
  const teams = new Map<string, string>();
  return entries.some((entry) => {
    const sector = sectorKey(entry.department);
    if (!sector) return false;
    const colleague = teams.get(sector);
    teams.set(sector, entry.employeeId);
    return colleague !== undefined && colleague !== entry.employeeId;
  });
}

export function VacationCalendar({ entries, today }: { entries: VacationEntry[]; today: string }) {
  const id = useId();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [sector, setSector] = useState("");
  const { offset, days } = vacationMonthDays(month);
  const planning = entries.filter((entry) => entry.status === "pendente" || entry.status === "aprovada");
  const sectors = new Map<string, string>();
  for (const entry of planning) {
    const key = sectorKey(entry.department);
    if (key && entry.department) sectors.set(key, entry.department);
  }
  const visible = planning.filter((entry) =>
    (!sector || (sector === "sem-setor" ? !sectorKey(entry.department) : sectorKey(entry.department) === sector)) &&
    entry.startDate <= (days[days.length - 1] ?? "") && entry.endDate >= (days[0] ?? ""),
  );

  return (
    <section className={layout.panel} aria-labelledby={`${id}-planning`}>
      <h2 id={`${id}-planning`}>Planejamento de férias</h2>
      <div className={styles.filters}>
        <div className={common.field}>
          <label htmlFor={`${id}-month`}>Mês do planejamento</label>
          <input id={`${id}-month`} type="month" min="2000-01" max="2099-12" value={month} onChange={(event) => setMonth(event.target.value)} />
        </div>
        <div className={common.field}>
          <label htmlFor={`${id}-sector`}>Setor</label>
          <select id={`${id}-sector`} value={sector} onChange={(event) => setSector(event.target.value)}>
            <option value="">Todos</option>
            {[...sectors].sort(([, first], [, second]) => first.localeCompare(second, "pt-BR")).map(([value, label]) =>
              <option key={value} value={value}>{label}</option>,
            )}
            <option value="sem-setor">Sem setor informado</option>
          </select>
        </div>
      </div>
      {!visible.length ? <p className={common.empty}>Nenhum período aprovado ou pendente para este planejamento.</p> : (
        <div className={styles.calendarScroll}>
          <div className={styles.planningCalendar} aria-label={`Calendário de férias de ${month}`}>
            {weekdays.map((day) => <strong key={day} className={styles.calendarWeekday}>{day}</strong>)}
            {Array.from({ length: offset }, (_, index) => <span key={`empty-${index}`} aria-hidden="true" />)}
            {days.map((date) => {
              const periods = visible.filter((entry) => entry.startDate <= date && date <= entry.endDate);
              const overlap = hasSectorOverlap(periods);
              return (
                <div key={date} className={styles.calendarDay} data-overlap={overlap}>
                  <time dateTime={date} aria-label={formatRequestDay(date)}>{Number(date.slice(-2))}</time>
                  {overlap && <strong className={styles.overlap}>Coincidência no setor</strong>}
                  {periods.length > 0 && <ul>{periods.map((entry) =>
                    <li key={entry.id}>{entry.employeeName} <span>{vacationStatuses[entry.status]}</span></li>,
                  )}</ul>}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
