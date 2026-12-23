"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import layout from "@/features/portal/module-page.module.css";
import common from "@/features/requests/request-screen.module.css";
import { formatRequestDay, formatRequestEvent, isRequestDate } from "@/features/requests/types";
import {
  maxOccurrenceNote,
  occurrenceStatuses,
  occurrenceTypes,
  type OccurrenceCreateInput,
  type OccurrenceEmployee,
  type OccurrenceEntry,
  type OccurrenceResult,
  type OccurrenceUpdateInput,
} from "./types";
import styles from "./occurrence-screen.module.css";

type Props = {
  preview?: boolean;
  role: "rh" | "colaborador";
  entries: OccurrenceEntry[];
  employees: OccurrenceEmployee[];
  error?: string;
  onCreate?: (input: OccurrenceCreateInput) => Promise<OccurrenceResult>;
  onUpdate: (input: OccurrenceUpdateInput) => Promise<OccurrenceResult>;
};

type Mutation = (result: OccurrenceResult) => void;
type OccurrenceType = OccurrenceCreateInput["type"];
type Decision = OccurrenceUpdateInput["status"];

const actionLabels = {
  em_analise: "Justificar",
  justificada: "Marcar como justificada",
  nao_justificada: "Marcar como não justificada",
  cancelada: "Cancelar ocorrência",
} satisfies Record<Decision, string>;

const confirmationLabels = {
  em_analise: "Enviar justificativa",
  justificada: "Confirmar justificativa",
  nao_justificada: "Confirmar recusa",
  cancelada: "Confirmar cancelamento",
} satisfies Record<Decision, string>;

const minDate = "2000-01-01";
const maxDate = "2099-12-31";
const fieldLengthError = "Use até 480 caracteres.";
const createError = "Não foi possível registrar a ocorrência. Tente novamente.";
const updateError = "Não foi possível atualizar a ocorrência. Tente novamente.";

function isOccurrenceType(value: unknown): value is OccurrenceType {
  return typeof value === "string" && Object.hasOwn(occurrenceTypes, value);
}

function CreateOccurrenceForm({ employees, disabled, onCreate, onResult }: {
  employees: OccurrenceEmployee[];
  disabled: boolean;
  onCreate: NonNullable<Props["onCreate"]>;
  onResult: Mutation;
}) {
  const id = useId();
  const submitting = useRef(false);
  const pendingRequest = useRef<{ signature: string; id: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || disabled) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const employeeId = String(fields.get("employeeId") ?? "");
    const date = fields.get("date");
    const type = fields.get("type");
    const note = String(fields.get("note") ?? "").trim();
    const minutesField = String(fields.get("minutes") ?? "").trim();
    const minutes = minutesField ? Number(minutesField) : null;

    if (!employees.some((employee) => employee.id === employeeId) || !isRequestDate(date) || !isOccurrenceType(type)) {
      setError("Informe o colaborador, a data e o tipo da ocorrência.");
      return;
    }
    if (minutes !== null && (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440)) {
      setError("Informe uma duração de 1 a 1.440 minutos.");
      return;
    }
    if (note.length > maxOccurrenceNote) {
      setError(fieldLengthError);
      return;
    }

    const signature = JSON.stringify([employeeId, date, type, note, minutes]);
    const requestId = pendingRequest.current?.signature === signature ? pendingRequest.current.id : crypto.randomUUID();
    pendingRequest.current = { signature, id: requestId };
    submitting.current = true;
    setBusy(true);
    setError("");

    try {
      const result = await onCreate({ id: requestId, employeeId, date, type, note, minutes });
      if (result.ok) {
        pendingRequest.current = null;
        form.reset();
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
      <h2 id={`${id}-title`}>Registrar ocorrência</h2>
      {employees.length === 0 ? (
        <p>Cadastre um colaborador ativo nesta unidade para registrar ocorrências.</p>
      ) : (
        <form onSubmit={submit} className={common.form}>
          <fieldset disabled={disabled || busy} className={common.fields}>
            <div className={styles.fieldsGrid}>
              <div className={common.field}>
                <label htmlFor={`${id}-employee`}>Colaborador</label>
                <select id={`${id}-employee`} name="employeeId" defaultValue="" required>
                  <option value="">Selecione um colaborador</option>
                  {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
                </select>
              </div>
              <div className={common.field}>
                <label htmlFor={`${id}-type`}>Tipo de ocorrência</label>
                <select id={`${id}-type`} name="type" defaultValue="" required>
                  <option value="">Selecione um tipo</option>
                  {Object.entries(occurrenceTypes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </div>
              <div className={common.field}>
                <label htmlFor={`${id}-date`}>Data da ocorrência</label>
                <input id={`${id}-date`} name="date" type="date" min={minDate} max={maxDate} required />
              </div>
              <div className={common.field}>
                <label htmlFor={`${id}-minutes`}>Duração em minutos <span>(opcional)</span></label>
                <input id={`${id}-minutes`} name="minutes" type="number" min={1} max={1440} step={1} />
              </div>
            </div>
            <div className={common.field}>
              <label htmlFor={`${id}-note`}>Observação <span>(opcional)</span></label>
              <textarea id={`${id}-note`} name="note" rows={2} maxLength={maxOccurrenceNote} />
            </div>
            {error && <p role="alert" className={common.error}>{error}</p>}
            <button type="submit" className={common.primary}>{busy ? "Registrando…" : "Registrar ocorrência"}</button>
          </fieldset>
        </form>
      )}
    </section>
  );
}

function History({ entry }: { entry: OccurrenceEntry }) {
  const {
    createdAt, createdByName, submittedAt, submittedByName, decidedAt, decidedByName, decisionNote, cancelledAt,
    cancelledByName, cancellationNote, cancelledFromStatus, status,
  } = entry;
  const decision = status === "cancelada" ? cancelledFromStatus : status;
  const decisionLabel = decision === "justificada" || decision === "nao_justificada" ? occurrenceStatuses[decision] : "Decisão registrada";

  return (
    <details className={common.history}>
      <summary>Histórico</summary>
      <ol>
        <li>
          <strong>Registrada por {createdByName}</strong>
          <time dateTime={createdAt}>{formatRequestEvent(createdAt)}</time>
        </li>
        {submittedAt && (
          <li>
            <strong>Justificativa enviada{submittedByName && ` por ${submittedByName}`}</strong>
            <time dateTime={submittedAt}>{formatRequestEvent(submittedAt)}</time>
          </li>
        )}
        {decidedAt && (
          <li>
            <strong>{decisionLabel}{decidedByName && ` por ${decidedByName}`}</strong>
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

function getDecisions(role: Props["role"], status: OccurrenceEntry["status"]): Decision[] {
  if (status === "cancelada") return [];
  if (role === "colaborador") return status === "aguardando_justificativa" ? ["em_analise"] : [];
  if (status === "aguardando_justificativa" || status === "em_analise") return ["justificada", "nao_justificada", "cancelada"];
  return ["cancelada"];
}

function OccurrenceActions({ entry, role, disabled, onUpdate, onResult }: {
  entry: OccurrenceEntry;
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
  const available = getDecisions(role, entry.status);
  const selected = decision && available.includes(decision) ? decision : null;

  useEffect(() => {
    if (selected) noteField.current?.focus();
  }, [selected]);

  function start(next: Decision, source: HTMLButtonElement) {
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
    if (!selected || submitting.current || disabled || entry.status === "cancelada") return;
    const note = String(new FormData(event.currentTarget).get("note") ?? "").trim();
    if (selected === "em_analise" && !note) {
      setError("Informe a justificativa antes de enviar.");
      return;
    }
    if (note.length > maxOccurrenceNote) {
      setError(fieldLengthError);
      return;
    }

    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await onUpdate({ id: entry.id, status: selected, expectedStatus: entry.status, note });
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

  if (available.length === 0) return null;

  return (
    <>
      <div className={common.actions}>
        {available.map((action) => (
          <button
            key={action}
            type="button"
            className={action === "em_analise" || action === "justificada" ? common.primary : common.secondary}
            aria-expanded={selected === action}
            aria-controls={selected ? `${id}-confirmation` : undefined}
            disabled={disabled || busy}
            onClick={(event) => start(action, event.currentTarget)}
          >
            {actionLabels[action]}
          </button>
        ))}
      </div>
      {selected && (
        <form id={`${id}-confirmation`} onSubmit={submit} className={common.confirm} key={selected}>
          <fieldset className={common.fields} disabled={disabled || busy}>
            <legend>{confirmationLabels[selected]}</legend>
            <div className={common.field}>
              <label htmlFor={`${id}-note`}>
                {selected === "em_analise" ? "Justificativa" : <>Observação <span>(opcional)</span></>}
              </label>
              <textarea ref={noteField} id={`${id}-note`} name="note" rows={3} required={selected === "em_analise"} maxLength={maxOccurrenceNote} />
            </div>
            {error && <p role="alert" className={common.error}>{error}</p>}
            <div className={common.actions}>
              <button type="submit" className={selected === "cancelada" || selected === "nao_justificada" ? common.danger : common.primary}>
                {busy ? "Salvando…" : confirmationLabels[selected]}
              </button>
              <button type="button" className={common.secondary} onClick={dismiss}>Voltar</button>
            </div>
          </fieldset>
        </form>
      )}
    </>
  );
}

function OccurrenceList({ role, entries, disabled, onUpdate, onResult }: Pick<Props, "role" | "entries" | "onUpdate"> & {
  disabled: boolean;
  onResult: Mutation;
}) {
  const id = useId();
  const [status, setStatus] = useState<OccurrenceEntry["status"] | "todas">("todas");
  const [month, setMonth] = useState("");
  const visible = entries.filter((entry) =>
    (status === "todas" || entry.status === status) && (!month || entry.date.slice(0, 7) === month),
  );
  const filtered = status !== "todas" || Boolean(month);

  return (
    <section className={layout.panel} aria-labelledby={`${id}-title`} aria-busy={disabled}>
      <h2 id={`${id}-title`}>{role === "rh" ? "Ocorrências da unidade" : "Ocorrências registradas"}</h2>
      <div className={styles.filters}>
        <div className={common.field}>
          <label htmlFor={`${id}-status`}>Situação</label>
          <select id={`${id}-status`} value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
            <option value="todas">Todas</option>
            {Object.entries(occurrenceStatuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
        <div className={common.field}>
          <label htmlFor={`${id}-month`}>Mês</label>
          <input id={`${id}-month`} type="month" min="2000-01" max="2099-12" value={month} onChange={(event) => setMonth(event.target.value)} />
        </div>
        {filtered && <button type="button" className={common.secondary} onClick={() => { setStatus("todas"); setMonth(""); }}>Limpar filtros</button>}
      </div>
      {visible.length === 0 ? (
        <p className={common.empty}>{filtered ? "Nenhuma ocorrência corresponde aos filtros." : "Nenhuma ocorrência registrada."}</p>
      ) : (
        <ul className={common.list}>
          {visible.map((entry) => (
            <li key={entry.id} id={`ocorrencia-${entry.id}`} tabIndex={-1} className={common.card}>
              <article>
                <header className={common.cardHeader}>
                  <div>
                    <h3>{occurrenceTypes[entry.type]}</h3>
                    <p>
                      {role === "rh" && <>{entry.employeeName} · </>}
                      <time dateTime={entry.date}>{formatRequestDay(entry.date)}</time>
                      {entry.minutes !== null && <> · {entry.minutes} min</>}
                    </p>
                  </div>
                  <span className={`${common.badge} ${styles.badge}`} data-status={entry.status}>{occurrenceStatuses[entry.status]}</span>
                </header>
                {entry.note && <p className={common.reason}>{entry.note}</p>}
                {entry.justification && (
                  <dl className={styles.justification}>
                    <dt>Justificativa</dt>
                    <dd>{entry.justification}</dd>
                  </dl>
                )}
                <OccurrenceActions entry={entry} role={role} disabled={disabled} onUpdate={onUpdate} onResult={onResult} />
                <History entry={entry} />
              </article>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function OccurrenceScreen({ preview = false, role, entries, employees, error, onCreate, onUpdate }: Props) {
  const router = useRouter();
  const [refreshing, startRefreshing] = useTransition();
  const [message, setMessage] = useState("");

  function showResult(result: OccurrenceResult) {
    setMessage(result.ok || result.refresh ? result.message : "");
    if (!preview && (result.ok || result.refresh)) startRefreshing(() => router.refresh());
  }

  return (
    <>
      {error && <p role="alert" className={common.storageError}>{error}</p>}
      {role === "rh" && onCreate && <CreateOccurrenceForm employees={employees} disabled={refreshing || Boolean(error)} onCreate={onCreate} onResult={showResult} />}
      <div className={common.feedback} role="status">{message && <p>{message}</p>}</div>
      {!error && <OccurrenceList role={role} entries={entries} disabled={refreshing} onUpdate={onUpdate} onResult={showResult} />}
    </>
  );
}
