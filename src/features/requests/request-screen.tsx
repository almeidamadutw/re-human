"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { moduleHref } from "@/features/dashboard/modules";
import layout from "@/features/portal/module-page.module.css";
import {
  demoEmployee,
  demoReviewer,
  getDemoRequestName,
  loadDemoRequests,
  makeDemoRequest,
  saveDemoRequests,
  type DemoRequest,
} from "./demo-requests";
import {
  formatRequestDay,
  formatRequestEvent,
  isPointAdjustmentOperation,
  isRequestDate,
  isRequestIntent,
  maxRequestTextLength,
  requestStatuses,
  requestTypes,
  type CreateRequestInput,
  type DecideRequestInput,
  type DecisionResult,
  type PointAdjustmentInput,
  type PointAdjustmentOperation,
  type RequestActionResult,
  type RequestIntent,
  type RequestRecord,
  type RequestStatus,
} from "./types";
import styles from "./request-screen.module.css";

type Props = {
  role: "rh" | "colaborador";
  intent?: RequestIntent;
  date?: string;
};

type RequestDetails = Omit<CreateRequestInput, "id">;
type ReviewRequest = (input: DecideRequestInput) => RequestActionResult | Promise<RequestActionResult>;
type AdjustRequest = (input: PointAdjustmentInput) => Promise<RequestActionResult>;
type ReviewMode = DecisionResult | "completar";
const requestError = "Não foi possível enviar a solicitação. Tente novamente.";
const reviewError = "Não foi possível registrar a decisão. Tente novamente.";
const adjustmentError = "Não foi possível registrar o ajuste. Tente novamente.";
const confirmationLabels = {
  aprovada: "Confirmar aprovação",
  recusada: "Confirmar recusa",
  completar: "Registrar ajuste",
} satisfies Record<ReviewMode, string>;

function readClockTime(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value)) return null;
  return value.length === 5 ? `${value}:00` : value;
}

function formatClockTime(value: string) {
  return value.length === 8 && value.endsWith(":00") ? value.slice(0, 5) : value;
}

function describeAdjustment({ operation, originalTime, effectiveTime }: NonNullable<RequestRecord["adjustment"]>) {
  const original = originalTime ? formatClockTime(originalTime) : "";
  const effective = effectiveTime ? formatClockTime(effectiveTime) : "";
  switch (operation) {
    case "adicionar": return `Batida adicionada às ${effective}`;
    case "substituir": return `Batida das ${original} substituída por ${effective}`;
    case "remover": return `Batida das ${original} removida`;
  }
}

function RequestForm({ intent, date, disabled, collectDetails = false, onSubmit }: Pick<Props, "intent" | "date"> & {
  disabled: boolean;
  collectDetails?: boolean;
  onSubmit: (input: RequestDetails) => RequestActionResult | Promise<RequestActionResult>;
}) {
  const id = useId();
  const submitting = useRef(false);
  const [type, setType] = useState(intent ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || disabled) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const requestType = data.get("type");
    const requestDate = data.get("date");
    const reason = String(data.get("reason") ?? "").trim();
    if (!isRequestIntent(requestType) || !isRequestDate(requestDate) || !reason || reason.length > maxRequestTextLength) {
      setError("Informe o tipo, uma data válida e um motivo de até 240 caracteres.");
      return;
    }

    const minutes = collectDetails && requestType === "compensacao" ? Number(data.get("minutes")) : null;
    if (minutes !== null && (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440)) {
      setError("Informe uma duração de 1 a 1.440 minutos.");
      return;
    }
    const time = collectDetails && requestType === "ajuste-ponto" ? String(data.get("time") ?? "") || null : null;

    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await onSubmit({ type: requestType, date: requestDate, reason, minutes, time });
      if (result.ok) {
        form.reset();
        setType(intent ?? "");
      } else {
        setError(result.message);
      }
    } catch {
      setError(requestError);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section className={layout.panel} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Nova solicitação</h2>
      <form onSubmit={submit} className={styles.form}>
        <fieldset disabled={disabled || busy} className={styles.fields}>
          <div className={styles.columns}>
            <div className={styles.field}>
              <label htmlFor={`${id}-type`}>Tipo de solicitação</label>
              <select id={`${id}-type`} name="type" value={type} onChange={(event) => {
                const value = event.target.value;
                setType(isRequestIntent(value) ? value : "");
              }} required>
                <option value="">Selecione um tipo</option>
                <option value="ajuste-ponto">{requestTypes["ajuste-ponto"]}</option>
                <option value="compensacao">{requestTypes.compensacao}</option>
              </select>
            </div>
            <div className={styles.field}>
              <label htmlFor={`${id}-date`}>Data</label>
              <input id={`${id}-date`} name="date" type="date" defaultValue={isRequestDate(date) ? date : ""} required />
            </div>
          </div>
          {collectDetails && type === "ajuste-ponto" && (
            <div className={styles.field}>
              <label htmlFor={`${id}-time`}>Horário correto <span>(opcional)</span></label>
              <input id={`${id}-time`} name="time" type="time" />
            </div>
          )}
          {collectDetails && type === "compensacao" && (
            <div className={styles.field}>
              <label htmlFor={`${id}-minutes`}>Duração em minutos</label>
              <input id={`${id}-minutes`} name="minutes" type="number" min={1} max={1440} step={1} required />
            </div>
          )}
          <div className={styles.field}>
            <label htmlFor={`${id}-reason`}>Motivo</label>
            <textarea
              id={`${id}-reason`}
              name="reason"
              rows={3}
              required
              maxLength={maxRequestTextLength}
              placeholder="Informe brevemente o motivo do pedido"
            />
          </div>
          {error && <p role="alert" className={styles.error}>{error}</p>}
          <button type="submit" className={styles.primary}>{busy ? "Enviando…" : "Enviar solicitação"}</button>
        </fieldset>
      </form>
    </section>
  );
}

function RequestHistory({ request }: { request: RequestRecord }) {
  const { decision, adjustment } = request;
  return (
    <details className={styles.history}>
      <summary>Histórico</summary>
      <ol>
        <li>
          <strong>Solicitação enviada</strong>
          <time dateTime={request.createdAt}>{formatRequestEvent(request.createdAt)}</time>
        </li>
        {decision && (
          <li>
            <strong>{requestStatuses[decision.result]} por {decision.reviewerName}</strong>
            <time dateTime={decision.date}>{formatRequestEvent(decision.date)}</time>
            {decision.note && <p>{decision.note}</p>}
          </li>
        )}
        {adjustment && (
          <li>
            <strong>Ajuste registrado por {adjustment.recordedByName}</strong>
            <time dateTime={adjustment.recordedAt}>{formatRequestEvent(adjustment.recordedAt)}</time>
          </li>
        )}
      </ol>
    </details>
  );
}

function AdjustmentFields({ requestedTime, operationField, disabled }: {
  requestedTime: string | null;
  operationField: RefObject<HTMLSelectElement | null>;
  disabled: boolean;
}) {
  const id = useId();
  const [operation, setOperation] = useState<PointAdjustmentOperation | "">("");

  return (
    <fieldset disabled={disabled} className={styles.fields}>
      <legend>Detalhes do ajuste</legend>
      <div className={styles.field}>
        <label htmlFor={`${id}-operation`}>Operação</label>
        <select ref={operationField} id={`${id}-operation`} name="operation" value={operation} onChange={(event) => {
          const value = event.target.value;
          setOperation(isPointAdjustmentOperation(value) ? value : "");
        }} required>
          <option value="">Selecione uma operação</option>
          <option value="adicionar">Adicionar batida</option>
          <option value="substituir">Substituir batida</option>
          <option value="remover">Remover batida</option>
        </select>
      </div>
      {operation && (
        <div className={styles.adjustmentTimes}>
          {operation !== "adicionar" && (
            <div className={styles.field}>
              <label htmlFor={`${id}-original`}>Horário da batida original</label>
              <input id={`${id}-original`} name="originalTime" type="time" step={1} required />
            </div>
          )}
          {operation !== "remover" && (
            <div className={styles.field}>
              <label htmlFor={`${id}-effective`}>Novo horário da batida</label>
              <input id={`${id}-effective`} name="effectiveTime" type="time" step={1} defaultValue={requestedTime ?? ""} required />
            </div>
          )}
        </div>
      )}
    </fieldset>
  );
}

function ReviewActions({ request, onReview, onAdjust, legacy = false }: {
  request: RequestRecord;
  onReview?: ReviewRequest;
  onAdjust?: AdjustRequest;
  legacy?: boolean;
}) {
  const noteId = useId();
  const approveButton = useRef<HTMLButtonElement>(null);
  const refuseButton = useRef<HTMLButtonElement>(null);
  const noteField = useRef<HTMLTextAreaElement>(null);
  const operationField = useRef<HTMLSelectElement>(null);
  const submitting = useRef(false);
  const [pendingResult, setPendingResult] = useState<ReviewMode | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const completing = pendingResult === "completar";
  const needsAdjustment = completing || (pendingResult === "aprovada" && request.type === "ajuste-ponto" && Boolean(onAdjust));

  useEffect(() => {
    if (pendingResult) (operationField.current ?? noteField.current)?.focus();
  }, [pendingResult]);

  function dismiss() {
    const trigger = pendingResult === "recusada" ? refuseButton : approveButton;
    setPendingResult(null);
    setError("");
    trigger.current?.focus();
  }

  function choose(result: ReviewMode) {
    setError("");
    setPendingResult(result);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pendingResult || submitting.current) return;
    const values = new FormData(event.currentTarget);
    const note = String(values.get("note") ?? "").trim();
    let recordDecision: (() => RequestActionResult | Promise<RequestActionResult>) | undefined;
    if (needsAdjustment && onAdjust) {
      const operation = values.get("operation");
      if (!isPointAdjustmentOperation(operation)) {
        setError("Selecione como corrigir a batida.");
        return;
      }
      const originalTime = operation !== "adicionar" ? readClockTime(values.get("originalTime")) : null;
      const effectiveTime = operation !== "remover" ? readClockTime(values.get("effectiveTime")) : null;
      if ((operation !== "adicionar" && !originalTime) || (operation !== "remover" && !effectiveTime)) {
        setError("Preencha os horários da operação selecionada.");
        return;
      }
      if (operation === "substituir" && originalTime === effectiveTime) {
        setError("O novo horário deve ser diferente da batida original.");
        return;
      }
      recordDecision = () => onAdjust({
        id: request.id,
        operation,
        originalTime,
        effectiveTime,
        approvePending: !completing,
        note,
      });
    } else if (pendingResult !== "completar" && onReview) {
      recordDecision = () => onReview({ id: request.id, result: pendingResult, note });
    }
    if (!recordDecision) return;

    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await recordDecision();
      if (result.ok) setPendingResult(null);
      else setError(result.message);
    } catch {
      setError(needsAdjustment ? adjustmentError : reviewError);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <div className={styles.actions}>
        <button ref={approveButton} type="button" className={styles.primary} disabled={busy} onClick={() => choose(legacy ? "completar" : "aprovada")}>
          {legacy ? "Completar ajuste" : "Aprovar"}
        </button>
        {!legacy && <button ref={refuseButton} type="button" className={styles.secondary} disabled={busy} onClick={() => choose("recusada")}>Recusar</button>}
      </div>
      {pendingResult && (
        <form onSubmit={submit} className={styles.confirm} key={pendingResult}>
          {needsAdjustment && <AdjustmentFields requestedTime={request.time} operationField={operationField} disabled={busy} />}
          {!completing && (
            <div className={styles.field}>
              <label htmlFor={noteId}>Observação <span>(opcional)</span></label>
              <textarea ref={noteField} id={noteId} name="note" rows={2} maxLength={maxRequestTextLength} disabled={busy} />
            </div>
          )}
          {error && <p role="alert" className={styles.error}>{error}</p>}
          <div className={styles.actions}>
            <button type="submit" disabled={busy} className={pendingResult === "recusada" ? styles.danger : styles.primary}>
              {busy ? "Registrando…" : confirmationLabels[pendingResult]}
            </button>
            <button type="button" className={styles.secondary} disabled={busy} onClick={dismiss}>Voltar</button>
          </div>
        </form>
      )}
    </>
  );
}

function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!hours) return `${remainder} min`;
  return remainder ? `${hours} h ${remainder} min` : `${hours} h`;
}

function RequestList({ role, requests, error, onReview, onAdjust }: {
  role: Props["role"];
  requests?: RequestRecord[];
  error?: string;
  onReview?: ReviewRequest;
  onAdjust?: AdjustRequest;
}) {
  const id = useId();
  const isRH = role === "rh";
  const [filter, setFilter] = useState<RequestStatus | "todas">("todas");
  const visibleRequests = requests?.filter((request) =>
    !isRH || filter === "todas" || (request.decision?.result ?? "pendente") === filter,
  ) ?? [];

  return (
    <section className={layout.panel} aria-labelledby={`${id}-title`}>
      <div className={styles.listHeader}>
        <h2 id={`${id}-title`}>{isRH ? "Solicitações da equipe" : "Seus pedidos"}</h2>
        {isRH && (
          <div className={styles.field}>
            <label htmlFor={`${id}-status`}>Situação</label>
            <select id={`${id}-status`} value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)}>
              <option value="todas">Todas</option>
              <option value="pendente">Pendentes</option>
              <option value="aprovada">Aprovadas</option>
              <option value="recusada">Recusadas</option>
            </select>
          </div>
        )}
      </div>
      {error && <p role="alert" className={styles.storageError}>{error}</p>}
      {!error && !requests && <p className={styles.empty}>Carregando solicitações…</p>}
      {!error && requests && visibleRequests.length === 0 && (
        <p className={styles.empty}>{isRH && filter !== "todas" ? "Nenhuma solicitação nesta situação." : "Nenhuma solicitação cadastrada."}</p>
      )}
      {visibleRequests.length > 0 && (
        <ul className={styles.list} role="list">
          {visibleRequests.map((request) => {
            const status = request.decision?.result ?? "pendente";
            const canReview = isRH && status === "pendente" && Boolean(onReview);
            const canComplete = isRH && status === "aprovada" && request.type === "ajuste-ponto" && !request.adjustment && Boolean(onAdjust);
            return (
              <li key={request.id} id={`solicitacao-${request.id}`} tabIndex={-1} className={styles.card}>
                <article aria-label={`${requestTypes[request.type]}, ${formatRequestDay(request.date)}`}>
                  <header className={styles.cardHeader}>
                    <div>
                      <h3>{requestTypes[request.type]}</h3>
                      <p>
                        {isRH && <>{request.employeeName} <span aria-hidden="true">·</span> </>}
                        <time dateTime={request.date}>{formatRequestDay(request.date)}</time>
                      </p>
                    </div>
                    <span className={styles.badge} data-status={status}>{requestStatuses[status]}</span>
                  </header>
                  {request.time && <p className={styles.detail}>Horário solicitado às {formatClockTime(request.time)}</p>}
                  {request.minutes !== null && <p className={styles.detail}>Duração solicitada de {formatDuration(request.minutes)}</p>}
                  <p className={styles.reason}>{request.reason}</p>
                  {request.adjustment && <p className={styles.detail}>{describeAdjustment(request.adjustment)}</p>}
                  {canComplete && <p className={styles.detail}>Detalhes do ajuste pendentes.</p>}
                  {(canReview || canComplete) && (
                    <ReviewActions request={request} onReview={onReview} onAdjust={onAdjust} legacy={canComplete} />
                  )}
                  <RequestHistory request={request} />
                </article>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function toDemoRecord(request: DemoRequest): RequestRecord {
  return {
    ...request,
    employeeName: getDemoRequestName(request.employeeId) ?? "Colaborador",
    minutes: null,
    time: null,
    decision: request.decision ? { ...request.decision, reviewerName: demoReviewer.fullName } : undefined,
  };
}

export function DemoRequestScreen({ role, intent, date }: Props) {
  const isRH = role === "rh";
  const [storage, setStorage] = useState<ReturnType<typeof loadDemoRequests> | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => setStorage(loadDemoRequests()), []);

  const requests = storage?.requests
    .filter((request) => isRH || request.employeeId === demoEmployee.id)
    .map(toDemoRecord);

  function persist(requests: DemoRequest[], success: string): RequestActionResult {
    const error = { ok: false, message: "Não foi possível gravar os dados da demonstração." };
    if (!storage?.writable) return error;
    if (!saveDemoRequests(requests)) {
      setStorage({ ...storage, writable: false });
      setMessage("");
      return error;
    }
    setStorage({ requests, writable: true });
    setMessage(success);
    return { ok: true, message: success };
  }

  function create({ type, date, reason }: RequestDetails): RequestActionResult {
    if (isRH || !storage) return { ok: false, message: requestError };
    const request = makeDemoRequest(type, date, reason);
    return persist([request, ...storage.requests], "Solicitação fictícia enviada para análise.");
  }

  function review({ id, result, note }: DecideRequestInput): RequestActionResult {
    if (!isRH || !storage || note.length > maxRequestTextLength ||
      !storage.requests.some((request) => request.id === id && !request.decision)) {
      return { ok: false, message: reviewError };
    }

    const decision = { result, date: new Date().toISOString(), note };
    const requests = storage.requests.map((request) => request.id === id ? { ...request, decision } : request);
    return persist(requests, `Solicitação ${result} na demonstração.`);
  }

  return (
    <>
      <aside className={styles.notice} aria-label="Demonstração">
        <div>
          <strong>Somente dados fictícios</strong>
          <p>As alterações da demonstração ficam nesta aba.</p>
        </div>
        <Link href={isRH ? moduleHref("minhas-solicitacoes", "colaborador", true) : moduleHref("aprovacoes", "rh", true)}>
          {isRH ? "Ver minhas solicitações" : "Ver aprovações do RH"}
          <ArrowUpRight size={16} aria-hidden="true" />
        </Link>
      </aside>
      {storage?.writable === false && (
        <p role="alert" className={styles.storageError}>Não foi possível gravar os dados desta aba. As alterações estão indisponíveis.</p>
      )}
      {!isRH && <RequestForm key={`${intent ?? ""}:${date ?? ""}`} intent={intent} date={date} disabled={!storage?.writable} onSubmit={create} />}
      <div role="status" className={styles.feedback}>{message && <p>{message}</p>}</div>
      <RequestList role={role} requests={requests} onReview={storage?.writable ? review : undefined} />
    </>
  );
}

type LiveProps = Props & {
  requests: RequestRecord[];
  error?: string;
  onCreate?: (input: CreateRequestInput) => Promise<RequestActionResult>;
  onDecide?: (input: DecideRequestInput) => Promise<RequestActionResult>;
  onAdjust?: AdjustRequest;
};

export function LiveRequestScreen({ role, intent, date, requests, error, onCreate, onDecide, onAdjust }: LiveProps) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const requestIds = useRef(new Map<string, string>());

  function refreshWithMessage(message: string) {
    setMessage(message);
    router.refresh();
  }

  async function create(input: RequestDetails): Promise<RequestActionResult> {
    if (!onCreate) return { ok: false, message: requestError };
    const key = JSON.stringify(input);
    const id = requestIds.current.get(key) ?? window.crypto.randomUUID();
    requestIds.current.set(key, id);
    setMessage("");
    const result = await onCreate({ ...input, id });
    if (result.ok) {
      requestIds.current.delete(key);
      refreshWithMessage(result.message);
    }
    return result;
  }

  async function review(input: DecideRequestInput): Promise<RequestActionResult> {
    if (!onDecide) return { ok: false, message: reviewError };
    setMessage("");
    const result = await onDecide(input);
    if (result.ok || result.refresh) refreshWithMessage(result.message);
    return result;
  }

  async function adjust(input: PointAdjustmentInput): Promise<RequestActionResult> {
    if (!onAdjust) return { ok: false, message: adjustmentError };
    setMessage("");
    const result = await onAdjust(input);
    if (result.ok || result.refresh) refreshWithMessage(result.message);
    return result;
  }

  return (
    <>
      {role === "colaborador" && (
        <RequestForm
          key={`${intent ?? ""}:${date ?? ""}`}
          intent={intent}
          date={date}
          disabled={Boolean(error) || !onCreate}
          collectDetails
          onSubmit={create}
        />
      )}
      <div role="status" className={styles.feedback}>{message && <p>{message}</p>}</div>
      <RequestList
        role={role}
        requests={requests}
        error={error}
        onReview={onDecide && !error ? review : undefined}
        onAdjust={onAdjust && !error ? adjust : undefined}
      />
    </>
  );
}
