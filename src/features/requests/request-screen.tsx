"use client";

import Link from "next/link";
import { ArrowUpRight, ClipboardCheck, ClipboardList } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { moduleHref } from "@/features/dashboard/modules";
import layout from "@/features/portal/module-page.module.css";
import {
  demoEmployee,
  demoReviewer,
  formatRequestDay,
  formatRequestEvent,
  getDemoRequestName,
  isRequestDate,
  isRequestIntent,
  loadDemoRequests,
  makeDemoRequest,
  maxRequestTextLength,
  requestStatuses,
  requestTypes,
  saveDemoRequests,
  type DemoRequest,
  type RequestDecision,
  type RequestIntent,
  type RequestStatus,
} from "./demo-requests";
import styles from "./request-screen.module.css";

type Props = {
  role: "rh" | "colaborador";
  preview: boolean;
  intent?: RequestIntent;
  date?: string;
};

type DecisionResult = RequestDecision["result"];

function RequestForm({ intent, date, disabled, onSubmit }: Pick<Props, "intent" | "date"> & {
  disabled: boolean;
  onSubmit: (request: DemoRequest) => boolean;
}) {
  const id = useId();
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const type = data.get("type");
    const requestDate = data.get("date");
    const reason = String(data.get("reason") ?? "").trim();
    if (!isRequestIntent(type) || !isRequestDate(requestDate) || !reason || reason.length > maxRequestTextLength) {
      setError("Informe o tipo, uma data válida e um motivo de até 240 caracteres.");
      return;
    }

    setError("");
    if (onSubmit(makeDemoRequest(type, requestDate, reason))) form.reset();
  }

  return (
    <section className={layout.panel} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Nova solicitação</h2>
      <form onSubmit={submit} className={styles.form}>
        <fieldset disabled={disabled} className={styles.fields}>
          <div className={styles.columns}>
            <div className={styles.field}>
              <label htmlFor={`${id}-type`}>Tipo de solicitação</label>
              <select id={`${id}-type`} name="type" defaultValue={intent ?? ""} required>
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
          <button type="submit" className={styles.primary}>Enviar solicitação</button>
        </fieldset>
      </form>
    </section>
  );
}

function RequestHistory({ request }: { request: DemoRequest }) {
  const { decision } = request;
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
            <strong>{requestStatuses[decision.result]} por {demoReviewer.fullName}</strong>
            <time dateTime={decision.date}>{formatRequestEvent(decision.date)}</time>
            {decision.note && <p>{decision.note}</p>}
          </li>
        )}
      </ol>
    </details>
  );
}

function ReviewActions({ requestId, onReview }: {
  requestId: string;
  onReview: (requestId: string, result: DecisionResult, note: string) => boolean;
}) {
  const noteId = useId();
  const approveButton = useRef<HTMLButtonElement>(null);
  const refuseButton = useRef<HTMLButtonElement>(null);
  const noteField = useRef<HTMLTextAreaElement>(null);
  const [pendingResult, setPendingResult] = useState<DecisionResult | null>(null);

  useEffect(() => {
    if (pendingResult) noteField.current?.focus();
  }, [pendingResult]);

  function dismiss() {
    const trigger = pendingResult === "aprovada" ? approveButton : refuseButton;
    setPendingResult(null);
    trigger.current?.focus();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pendingResult) return;
    const note = String(new FormData(event.currentTarget).get("note") ?? "").trim();
    if (onReview(requestId, pendingResult, note)) setPendingResult(null);
  }

  return (
    <>
      <div className={styles.actions}>
        <button ref={approveButton} type="button" className={styles.primary} onClick={() => setPendingResult("aprovada")}>Aprovar</button>
        <button ref={refuseButton} type="button" className={styles.secondary} onClick={() => setPendingResult("recusada")}>Recusar</button>
      </div>
      {pendingResult && (
        <form onSubmit={submit} className={styles.confirm} key={pendingResult}>
          <div className={styles.field}>
            <label htmlFor={noteId}>Observação <span>(opcional)</span></label>
            <textarea ref={noteField} id={noteId} name="note" rows={2} maxLength={maxRequestTextLength} />
          </div>
          <div className={styles.actions}>
            <button type="submit" className={pendingResult === "aprovada" ? styles.primary : styles.danger}>
              {pendingResult === "aprovada" ? "Confirmar aprovação" : "Confirmar recusa"}
            </button>
            <button type="button" className={styles.secondary} onClick={dismiss}>Voltar</button>
          </div>
        </form>
      )}
    </>
  );
}

function DemoRequests({ role, intent, date }: Omit<Props, "preview">) {
  const id = useId();
  const isRH = role === "rh";
  const [storage, setStorage] = useState<ReturnType<typeof loadDemoRequests> | null>(null);
  const [filter, setFilter] = useState<RequestStatus | "todas">("todas");
  const [message, setMessage] = useState("");

  useEffect(() => setStorage(loadDemoRequests()), []);

  const visibleRequests = (storage?.requests ?? [])
    .filter((request) => isRH || request.employeeId === demoEmployee.id)
    .filter((request) => !isRH || filter === "todas" || (request.decision?.result ?? "pendente") === filter);

  function persist(requests: DemoRequest[], success: string) {
    if (!storage?.writable) return false;
    if (!saveDemoRequests(requests)) {
      setStorage({ ...storage, writable: false });
      setMessage("");
      return false;
    }
    setStorage({ requests, writable: true });
    setMessage(success);
    return true;
  }

  function create(request: DemoRequest) {
    if (isRH || !storage) return false;
    return persist([request, ...storage.requests], "Solicitação fictícia enviada para análise.");
  }

  function review(requestId: string, result: DecisionResult, note: string) {
    if (!isRH || !storage || note.length > maxRequestTextLength) return false;
    if (!storage.requests.some((request) => request.id === requestId && !request.decision)) return false;

    const decision = { result, date: new Date().toISOString(), note };
    const requests = storage.requests.map((request) => request.id === requestId ? { ...request, decision } : request);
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
        {!storage && <p className={styles.empty}>Carregando solicitações…</p>}
        {storage && visibleRequests.length === 0 && (
          <p className={styles.empty}>{isRH && filter !== "todas" ? "Nenhuma solicitação nesta situação." : "Nenhuma solicitação cadastrada."}</p>
        )}
        {visibleRequests.length > 0 && (
          <ul className={styles.list} role="list">
            {visibleRequests.map((request) => {
              const status = request.decision?.result ?? "pendente";
              return (
                <li key={request.id} className={styles.card}>
                  <article aria-label={`${requestTypes[request.type]}, ${formatRequestDay(request.date)}`}>
                    <header className={styles.cardHeader}>
                      <div>
                        <h3>{requestTypes[request.type]}</h3>
                        <p>{isRH && <>{getDemoRequestName(request.employeeId)} <span aria-hidden="true">·</span> </>}
                          <time dateTime={request.date}>{formatRequestDay(request.date)}</time>
                        </p>
                      </div>
                      <span className={styles.badge} data-status={status}>{requestStatuses[status]}</span>
                    </header>
                    <p className={styles.reason}>{request.reason}</p>
                    {isRH && status === "pendente" && storage?.writable && <ReviewActions requestId={request.id} onReview={review} />}
                    <RequestHistory request={request} />
                  </article>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

export function RequestScreen({ role, preview, intent, date }: Props) {
  if (preview) return <DemoRequests key={role} role={role} intent={intent} date={date} />;

  const isRH = role === "rh";
  return (
    <section className={layout.panel} aria-labelledby="request-availability">
      <div className={layout.emblem}>
        {isRH ? <ClipboardCheck size={23} aria-hidden="true" /> : <ClipboardList size={23} aria-hidden="true" />}
      </div>
      <h2 id="request-availability">{isRH ? "Aprovações em preparação" : "Solicitações em preparação"}</h2>
      <p>
        {isRH
          ? "A análise e o histórico dos pedidos de ajuste de ponto e de compensação de horas ainda não estão disponíveis nesta área."
          : "O envio e o acompanhamento dos pedidos de ajuste de ponto e de compensação de horas ainda não estão disponíveis nesta área."}
      </p>
    </section>
  );
}
