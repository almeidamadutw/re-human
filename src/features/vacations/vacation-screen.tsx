"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import layout from "@/features/portal/module-page.module.css";
import common from "@/features/requests/request-screen.module.css";
import { formatRequestDay, formatRequestEvent, isRequestDate } from "@/features/requests/types";
import {
  maxVacationNote,
  vacationStatuses,
  type VacationBalanceEntry,
  type VacationBalanceInput,
  type VacationCreateInput,
  type VacationEmployee,
  type VacationEntry,
  type VacationResult,
  type VacationStatus,
  type VacationUpdateInput,
} from "./types";
import { VacationBalances, VacationCalendar } from "./vacation-planning";
import styles from "./vacation-screen.module.css";

type Props = {
  preview?: boolean;
  role: "rh" | "colaborador";
  entries: VacationEntry[];
  employees: VacationEmployee[];
  balances?: VacationBalanceEntry[];
  today?: string;
  ownRecordId?: string;
  error?: string;
  onCreate: (input: VacationCreateInput) => Promise<VacationResult>;
  onUpdate: (input: VacationUpdateInput) => Promise<VacationResult>;
  onSaveBalance?: (input: VacationBalanceInput) => Promise<VacationResult>;
};

type Decision = VacationUpdateInput["status"];
type Mutation = (result: VacationResult) => void;

const confirmationLabels = {
  aprovada: "Confirmar aprovação",
  recusada: "Confirmar recusa",
  cancelada: "Confirmar cancelamento",
} satisfies Record<Decision, string>;

const minDate = "2000-01-01";
const maxDate = "2099-12-31";
const createError = "Não foi possível registrar o período. Tente novamente.";
const updateError = "Não foi possível atualizar o período. Tente novamente.";

function countDays(start: string, end: string) {
  return (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1;
}

function daysLabel(days: number) {
  return days === 1 ? "1 dia corrido" : `${days} dias corridos`;
}

function VacationForm({ role, employees, ownRecordId, disabled, onCreate, onResult }: Pick<Props, "role" | "employees" | "ownRecordId" | "onCreate"> & {
  disabled: boolean;
  onResult: Mutation;
}) {
  const isRH = role === "rh";
  const id = useId();
  const submitting = useRef(false);
  const pendingRequest = useRef<{ signature: string; id: string } | null>(null);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const days = isRequestDate(startDate) && isRequestDate(endDate) && endDate >= startDate ? countDays(startDate, endDate) : 0;
  const unavailable = isRH ? !employees.length : !ownRecordId;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || disabled || unavailable) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const employeeId = isRH ? String(fields.get("employeeId") ?? "") : ownRecordId;
    const note = String(fields.get("note") ?? "").trim();

    if (!employeeId || (isRH && !employees.some((employee) => employee.id === employeeId))) {
      setError("Selecione um colaborador da unidade.");
      return;
    }
    if (!days) {
      setError("Informe um início e um último dia de férias válidos, em ordem.");
      return;
    }
    if (note.length > maxVacationNote) {
      setError("A observação pode ter até 240 caracteres.");
      return;
    }

    const signature = JSON.stringify([employeeId, startDate, endDate, note]);
    const requestId = pendingRequest.current?.signature === signature ? pendingRequest.current.id : crypto.randomUUID();
    pendingRequest.current = { signature, id: requestId };
    submitting.current = true;
    setBusy(true);
    setError("");

    try {
      const result = await onCreate({ id: requestId, employeeId, startDate, endDate, note });
      if (result.ok) {
        pendingRequest.current = null;
        form.reset();
        setStartDate("");
        setEndDate("");
      } else {
        setError(result.message);
      }
      onResult(result);
    } catch {
      setError(createError);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section className={layout.panel} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{isRH ? "Registrar férias aprovadas" : "Solicitar férias"}</h2>
      {unavailable ? (
        <p>{isRH ? "Cadastre um colaborador ativo nesta unidade para registrar férias." : "O RH precisa vincular sua ficha para liberar as solicitações."}</p>
      ) : (
        <form method="post" onSubmit={submit} className={common.form}>
          <fieldset disabled={disabled || busy} className={common.fields}>
            {isRH && (
              <div className={common.field}>
                <label htmlFor={`${id}-employee`}>Colaborador</label>
                <select id={`${id}-employee`} name="employeeId" defaultValue="" required>
                  <option value="">Selecione um colaborador</option>
                  {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
                </select>
              </div>
            )}
            <div className={styles.dateFields}>
              <div className={common.field}>
                <label htmlFor={`${id}-start`}>Início das férias</label>
                <input id={`${id}-start`} name="startDate" type="date" min={minDate} max={maxDate} value={startDate} onChange={(event) => setStartDate(event.target.value)} required />
              </div>
              <div className={common.field}>
                <label htmlFor={`${id}-end`}>Último dia de férias</label>
                <input id={`${id}-end`} name="endDate" type="date" min={startDate || minDate} max={maxDate} value={endDate} onChange={(event) => setEndDate(event.target.value)} required />
              </div>
            </div>
            {days > 0 && <output className={styles.dayCount} htmlFor={`${id}-start ${id}-end`}>{daysLabel(days)}</output>}
            <div className={common.field}>
              <label htmlFor={`${id}-note`}>Observação <span>(opcional)</span></label>
              <textarea id={`${id}-note`} name="note" rows={2} maxLength={maxVacationNote} />
            </div>
            {error && <p role="alert" className={common.error}>{error}</p>}
            <button type="submit" className={common.primary}>{busy ? "Enviando…" : isRH ? "Registrar férias" : "Enviar solicitação"}</button>
          </fieldset>
        </form>
      )}
    </section>
  );
}

function History({ entry }: { entry: VacationEntry }) {
  const { createdAt, createdByName, decidedAt, decidedByName, decisionNote, cancelledAt, cancelledByName, cancellationNote } = entry;

  return (
    <details className={common.history}>
      <summary>Histórico</summary>
      <ol>
        <li>
          <strong>Registrada por {createdByName}</strong>
          <time dateTime={createdAt}>{formatRequestEvent(createdAt)}</time>
        </li>
        {decidedAt && (
          <li>
            <strong>{entry.status === "recusada" ? "Recusada" : "Aprovada"}{decidedByName && ` por ${decidedByName}`}</strong>
            <time dateTime={decidedAt}>{formatRequestEvent(decidedAt)}</time>
            {decisionNote && <p>{decisionNote}</p>}
          </li>
        )}
        {cancelledAt && (
          <li>
            <strong>Cancelada{cancelledByName && ` por ${cancelledByName}`}</strong>
            <time dateTime={cancelledAt}>{formatRequestEvent(cancelledAt)}</time>
            {cancellationNote && <p>{cancellationNote}</p>}
          </li>
        )}
      </ol>
    </details>
  );
}

function VacationActions({ entry, role, disabled, onUpdate, onResult }: {
  entry: VacationEntry;
  role: Props["role"];
  disabled: boolean;
  onUpdate: Props["onUpdate"];
  onResult: Mutation;
}) {
  const id = useId();
  const noteField = useRef<HTMLTextAreaElement>(null);
  const openedBy = useRef<HTMLButtonElement | null>(null);
  const submitting = useRef(false);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const canReview = role === "rh" && entry.status === "pendente";
  const canCancel = entry.status === "pendente" || (role === "rh" && entry.status === "aprovada");

  useEffect(() => {
    if (decision) noteField.current?.focus();
  }, [decision]);

  function selectDecision(next: Decision, source: HTMLButtonElement) {
    openedBy.current = source;
    setDecision(next);
    setError("");
  }

  function dismiss() {
    setDecision(null);
    setError("");
    openedBy.current?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!decision || submitting.current || disabled || (entry.status !== "pendente" && entry.status !== "aprovada")) return;
    const fields = new FormData(event.currentTarget);
    const note = String(fields.get("note") ?? "").trim();
    if (note.length > maxVacationNote) {
      setError("A observação pode ter até 240 caracteres.");
      return;
    }

    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await onUpdate({ id: entry.id, status: decision, expectedStatus: entry.status, note });
      if (result.ok) setDecision(null);
      else setError(result.message);
      onResult(result);
    } catch {
      setError(updateError);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  if (!canReview && !canCancel) return null;

  return (
    <>
      <div className={common.actions}>
        {canReview && (
          <>
            <button type="button" className={common.primary} disabled={disabled || busy} onClick={(event) => selectDecision("aprovada", event.currentTarget)}>Aprovar</button>
            <button type="button" className={common.secondary} disabled={disabled || busy} onClick={(event) => selectDecision("recusada", event.currentTarget)}>Recusar</button>
          </>
        )}
        {canCancel && (
          <button type="button" className={common.secondary} disabled={disabled || busy} onClick={(event) => selectDecision("cancelada", event.currentTarget)}>
            {entry.status === "aprovada" ? "Cancelar período" : "Cancelar solicitação"}
          </button>
        )}
      </div>
      {decision && (
        <form method="post" onSubmit={submit} className={common.confirm} key={decision}>
          <fieldset className={common.fields} disabled={disabled || busy}>
            <legend>{confirmationLabels[decision]}</legend>
            <div className={common.field}>
              <label htmlFor={`${id}-decision`}>Observação <span>(opcional)</span></label>
              <textarea ref={noteField} id={`${id}-decision`} name="note" rows={2} maxLength={maxVacationNote} />
            </div>
            {error && <p role="alert" className={common.error}>{error}</p>}
            <div className={common.actions}>
              <button type="submit" className={decision === "aprovada" ? common.primary : common.danger}>{busy ? "Salvando…" : confirmationLabels[decision]}</button>
              <button type="button" className={common.secondary} onClick={dismiss}>Voltar</button>
            </div>
          </fieldset>
        </form>
      )}
    </>
  );
}

function VacationList({ role, entries, disabled, onUpdate, onResult }: Pick<Props, "role" | "entries" | "onUpdate"> & {
  disabled: boolean;
  onResult: Mutation;
}) {
  const id = useId();
  const [status, setStatus] = useState<VacationStatus | "todas">("todas");
  const [month, setMonth] = useState("");
  const visible = entries.filter((entry) =>
    (status === "todas" || entry.status === status) &&
    (!month || (entry.startDate.slice(0, 7) <= month && entry.endDate.slice(0, 7) >= month)),
  );
  const filtered = status !== "todas" || Boolean(month);

  return (
    <section className={layout.panel} aria-labelledby={`${id}-title`} aria-busy={disabled}>
      <h2 id={`${id}-title`}>{role === "rh" ? "Períodos de férias" : "Meus períodos"}</h2>
      <div className={styles.filters}>
        <div className={common.field}>
          <label htmlFor={`${id}-status`}>Situação</label>
          <select id={`${id}-status`} value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
            <option value="todas">Todas</option>
            <option value="pendente">Pendentes</option>
            <option value="aprovada">Aprovadas</option>
            <option value="recusada">Recusadas</option>
            <option value="cancelada">Canceladas</option>
          </select>
        </div>
        <div className={common.field}>
          <label htmlFor={`${id}-month`}>Mês</label>
          <input id={`${id}-month`} type="month" min="2000-01" max="2099-12" value={month} onChange={(event) => setMonth(event.target.value)} />
        </div>
        {filtered && <button type="button" className={common.secondary} onClick={() => { setStatus("todas"); setMonth(""); }}>Limpar filtros</button>}
      </div>
      {visible.length === 0 ? (
        <p className={common.empty}>{filtered ? "Nenhum período corresponde aos filtros." : "Nenhum período de férias registrado."}</p>
      ) : (
        <ul className={common.list}>
          {visible.map((entry) => (
            <li key={entry.id} id={`ferias-${entry.id}`} tabIndex={-1} className={common.card}>
              <article>
                <header className={common.cardHeader}>
                  <div>
                    <h3>{role === "rh" ? entry.employeeName : daysLabel(countDays(entry.startDate, entry.endDate))}</h3>
                    <p>
                      <time dateTime={entry.startDate}>{formatRequestDay(entry.startDate)}</time>
                      {" a "}
                      <time dateTime={entry.endDate}>{formatRequestDay(entry.endDate)}</time>
                      {role === "rh" && <> · {daysLabel(countDays(entry.startDate, entry.endDate))}</>}
                    </p>
                  </div>
                  <span className={`${common.badge} ${styles.badge}`} data-status={entry.status}>{vacationStatuses[entry.status]}</span>
                </header>
                {entry.note && <p className={common.reason}>{entry.note}</p>}
                <VacationActions entry={entry} role={role} disabled={disabled} onUpdate={onUpdate} onResult={onResult} />
                <History entry={entry} />
              </article>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function VacationScreen({ preview = false, role, entries, employees, balances = [], today, ownRecordId, error, onCreate, onUpdate, onSaveBalance }: Props) {
  const router = useRouter();
  const [hydrated, setHydrated] = useState(false);
  const [refreshing, startRefreshing] = useTransition();
  const [message, setMessage] = useState("");
  const disabled = !hydrated || refreshing;

  useEffect(() => setHydrated(true), []);

  function showResult(result: VacationResult) {
    setMessage(result.ok || result.refresh ? result.message : "");
    if (!preview && (result.ok || result.refresh)) startRefreshing(() => router.refresh());
  }

  return (
    <>
      {error && <p role="alert" className={common.storageError}>{error}</p>}
      {!error && today && (
        <VacationBalances entries={entries} balances={balances} employees={employees} ownRecordId={ownRecordId}
          today={today} onSave={onSaveBalance} disabled={disabled} onResult={showResult} />
      )}
      {!error && today && role === "rh" && <VacationCalendar entries={entries} today={today} />}
      <VacationForm role={role} employees={employees} ownRecordId={ownRecordId} disabled={disabled || Boolean(error)} onCreate={onCreate} onResult={showResult} />
      <div className={common.feedback} role="status">{message && <p>{message}</p>}</div>
      {!error && <VacationList role={role} entries={entries} disabled={disabled} onUpdate={onUpdate} onResult={showResult} />}
    </>
  );
}
