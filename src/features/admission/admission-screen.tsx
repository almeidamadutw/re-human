"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import layout from "@/features/portal/module-page.module.css";
import common from "@/features/requests/request-screen.module.css";
import { formatRequestEvent } from "@/features/requests/types";
import { uploadPrivateFile } from "@/lib/storage/upload-private-file";
import {
  admissionBucket, admissionDocumentMimeTypes, admissionStatuses, maxAdmissionDocumentBytes,
  maxAdmissionDocumentFileName, maxAdmissionDocumentNote, maxAdmissionDocumentTitle,
  type AdmissionCheck, type AdmissionDocumentRequest, type AdmissionEmployee, type AdmissionPrepareResult,
  type AdmissionRequestInput, type AdmissionResult, type AdmissionReviewInput, type AdmissionUploadInput,
} from "./types";
import styles from "./admission-screen.module.css";

type Props = {
  role: "rh" | "colaborador";
  employeeOptions: AdmissionEmployee[];
  selectedEmployee?: AdmissionEmployee;
  checks: AdmissionCheck[];
  requests: AdmissionDocumentRequest[];
  error?: string;
  preview?: boolean;
  onRequest?: (input: AdmissionRequestInput) => Promise<AdmissionResult>;
  onPrepare?: (input: AdmissionUploadInput) => Promise<AdmissionPrepareResult>;
  onFinalize?: (id: string, path: string) => Promise<AdmissionResult>;
  onReview?: (input: AdmissionReviewInput) => Promise<AdmissionResult>;
};

type Feedback = (result: AdmissionResult) => void;
type Review = AdmissionReviewInput["status"];

const sections = [
  ["pessoal", "Dados pessoais"],
  ["profissional", "Dados profissionais"],
  ["pagamento", "Dados de pagamento"],
] as const;
const formats = [
  ["application/pdf", [37, 80, 68, 70, 45]],
  ["image/jpeg", [255, 216, 255]],
  ["image/png", [137, 80, 78, 71, 13, 10, 26, 10]],
] as const;
const saveError = "Não foi possível salvar. Tente novamente.";
const uploadError = "Não foi possível concluir o envio. Tente novamente.";

function EmployeeChecks({ checks }: { checks: AdmissionCheck[] }) {
  return (
    <div className={styles.checks}>
      {sections.map(([section, label]) => (
        <section key={section} className={styles.checkGroup} aria-label={label}>
          <h3>{label}</h3>
          <ul>
            {checks.filter((item) => item.section === section).map(({ label, complete }) => (
              <li key={label}>
                <span>{label}</span>
                <span className={`${common.badge} ${styles.badge}`} data-status={complete ? "conferido" : "solicitado"}>
                  {complete ? "Preenchido" : "Pendente"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function RequestForm({ employee, disabled, onRequest, feedback }: {
  employee: AdmissionEmployee;
  disabled: boolean;
  onRequest: NonNullable<Props["onRequest"]>;
  feedback: Feedback;
}) {
  const id = useId();
  const attempt = useRef<{ signature: string; id: string } | null>(null);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || disabled) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const title = String(fields.get("title") ?? "").trim();
    const note = String(fields.get("note") ?? "").trim();
    if (!title || title.length > maxAdmissionDocumentTitle || note.length > maxAdmissionDocumentNote) {
      setError("Confira o nome do documento e a observação.");
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const signature = JSON.stringify([employee.id, title, note]);
      const requestId = attempt.current?.signature === signature ? attempt.current.id : crypto.randomUUID();
      attempt.current = { signature, id: requestId };
      const result = await onRequest({ id: requestId, employeeId: employee.id, title, note });
      if (result.ok) {
        attempt.current = null;
        form.reset();
      } else setError(result.message);
      feedback(result);
    } catch {
      setError(saveError);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <form method="post" onSubmit={submit} className={common.form}>
      <fieldset disabled={busy || disabled} className={common.fields}>
        <div className={common.field}>
          <label htmlFor={`${id}-title`}>Nome do documento</label>
          <input id={`${id}-title`} name="title" maxLength={maxAdmissionDocumentTitle} required />
        </div>
        <div className={common.field}>
          <label htmlFor={`${id}-note`}>Observação <span>(opcional)</span></label>
          <textarea id={`${id}-note`} name="note" maxLength={maxAdmissionDocumentNote} rows={2} />
        </div>
        {error && <p role="alert" className={common.error}>{error}</p>}
        <button type="submit" className={common.primary}>{busy ? "Solicitando…" : "Solicitar documento"}</button>
      </fieldset>
    </form>
  );
}

function UploadForm({ request, disabled, prepare, finalize, feedback }: {
  request: AdmissionDocumentRequest;
  disabled: boolean;
  prepare: NonNullable<Props["onPrepare"]>;
  finalize: NonNullable<Props["onFinalize"]>;
  feedback: Feedback;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const attempt = useRef<{ file: File; id: string } | null>(null);
  const submitting = useRef(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || disabled) return;
    const file = input.current?.files?.[0];
    const name = file?.name.trim();
    if (!file || !file.size || file.size > maxAdmissionDocumentBytes || !name ||
      name.length > maxAdmissionDocumentFileName || /[\x00-\x1f\x7f/\\]/.test(name)) {
      setError("Selecione um arquivo PDF, JPG ou PNG de até 10 MiB.");
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
      const mimeType = formats.find(([, bytes]) => bytes.every((byte, index) => header[index] === byte))?.[0];
      if (!mimeType) {
        setError("Selecione um arquivo válido em PDF, JPG ou PNG.");
        return;
      }
      const uploadId = attempt.current?.file === file ? attempt.current.id : crypto.randomUUID();
      attempt.current = { file, id: uploadId };
      const prepared = await prepare({ id: uploadId, requestId: request.id, fileName: name, mimeType, sizeBytes: file.size });
      if (!prepared.ok) {
        setError(prepared.message);
        feedback(prepared);
        return;
      }
      let result: AdmissionResult;
      if (prepared.ready) {
        result = { ok: true, message: "Documento enviado para conferência." };
      } else {
        const uploaded = await uploadPrivateFile(admissionBucket, prepared.path, prepared.token, file, mimeType);
        result = await finalize(uploadId, prepared.path);
        if (!result.ok && !uploaded) result = { ...result, message: uploadError };
      }
      if (result.ok) {
        attempt.current = null;
        setOpen(false);
      } else setError(result.message);
      feedback(result);
    } catch {
      setError(uploadError);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <div className={common.actions}>
        <button type="button" className={common.primary} disabled={disabled || busy} aria-expanded={open} onClick={() => setOpen(!open)}>
          {request.status === "correcao" ? "Reenviar documento" : "Enviar documento"}
        </button>
      </div>
      {open && (
        <form method="post" onSubmit={submit} className={common.confirm}>
          <fieldset disabled={disabled || busy} className={common.fields}>
            <div className={common.field}>
              <label htmlFor={`${id}-file`}>Arquivo</label>
              <input ref={input} id={`${id}-file`} type="file" required accept={`.pdf,.jpg,.jpeg,.png,${admissionDocumentMimeTypes.join(",")}`}
                aria-describedby={`${id}-formats`} onChange={() => { attempt.current = null; }} />
              <small id={`${id}-formats`} className={styles.help}>PDF, JPG ou PNG de até 10 MiB.</small>
            </div>
            {error && <p role="alert" className={common.error}>{error}</p>}
            <button type="submit" className={common.primary}>{busy ? "Enviando…" : "Confirmar envio"}</button>
          </fieldset>
        </form>
      )}
    </>
  );
}

function ReviewForm({ request, disabled, onReview, feedback }: {
  request: AdmissionDocumentRequest;
  disabled: boolean;
  onReview: NonNullable<Props["onReview"]>;
  feedback: Feedback;
}) {
  const id = useId();
  const submitting = useRef(false);
  const [decision, setDecision] = useState<{ status: Review; expectedUpdatedAt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function choose(status: Review) {
    setError("");
    setDecision({ status, expectedUpdatedAt: request.updatedAt });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!decision || disabled || submitting.current) return;
    const note = String(new FormData(event.currentTarget).get("note") ?? "").trim();
    if ((decision.status === "correcao" && !note) || note.length > maxAdmissionDocumentNote) {
      setError("Confira o motivo da correção.");
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await onReview({ id: request.id, ...decision, note });
      if (result.ok || result.refresh) setDecision(null);
      else setError(result.message);
      feedback(result);
    } catch {
      setError(saveError);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <div className={common.actions}>
        <button type="button" className={common.primary} disabled={disabled || busy} onClick={() => choose("conferido")}>Marcar como conferido</button>
        <button type="button" className={common.secondary} disabled={disabled || busy} onClick={() => choose("correcao")}>Pedir correção</button>
      </div>
      {decision && (
        <form method="post" onSubmit={submit} className={common.confirm} key={decision.status}>
          <fieldset disabled={disabled || busy} className={common.fields}>
            <div className={common.field}>
              <label htmlFor={`${id}-note`}>{decision.status === "correcao" ? "Motivo da correção" : <>Observação <span>(opcional)</span></>}</label>
              <textarea id={`${id}-note`} name="note" maxLength={maxAdmissionDocumentNote} rows={2} required={decision.status === "correcao"} />
            </div>
            {error && <p role="alert" className={common.error}>{error}</p>}
            <div className={styles.actions}>
              <button type="submit" className={common.primary}>
                {busy ? "Salvando…" : decision.status === "correcao" ? "Confirmar correção" : "Confirmar conferência"}
              </button>
              <button type="button" className={common.secondary} onClick={() => setDecision(null)}>Voltar</button>
            </div>
          </fieldset>
        </form>
      )}
    </>
  );
}

function DocumentHistory({ request, preview, currentFileId }: {
  request: AdmissionDocumentRequest;
  preview?: boolean;
  currentFileId?: string;
}) {
  return (
    <details className={common.history}>
      <summary>Histórico</summary>
      <ol>
        {request.history.map((event) => (
          <li key={event.id}>
            <strong>{admissionStatuses[event.kind]} · {event.actorName}</strong>
            <time dateTime={event.createdAt}>{formatRequestEvent(event.createdAt)}</time>
            {event.note && <p>{event.note}</p>}
            {event.fileId && event.fileName && (preview || event.fileId === currentFileId ? <p>{event.fileName}</p> : (
              <a className={styles.link} href={`/painel/checklist-admissao/arquivo/${encodeURIComponent(event.fileId)}`}>
                Baixar arquivo · {event.fileName}
              </a>
            ))}
          </li>
        ))}
      </ol>
    </details>
  );
}

export function AdmissionScreen({ role, employeeOptions, selectedEmployee, checks, requests, error, preview, onRequest, onPrepare, onFinalize, onReview }: Props) {
  const router = useRouter();
  const id = useId();
  const [refreshing, startRefresh] = useTransition();
  const [interactive, setInteractive] = useState(false);
  const [message, setMessage] = useState("");
  const isRH = role === "rh";
  const mutationDisabled = refreshing || !interactive;

  useEffect(() => setInteractive(true), []);

  function feedback(result: AdmissionResult) {
    setMessage(result.ok || result.refresh ? result.message : "");
    if (result.ok || result.refresh) startRefresh(() => router.refresh());
  }

  return (
    <>
      {isRH && (
        <section className={layout.panel} aria-labelledby={`${id}-employee-heading`}>
          <h2 id={`${id}-employee-heading`}>Ficha de admissão</h2>
          {employeeOptions.length ? (
            <form method="get" className={styles.filters}>
              {preview && <input type="hidden" name="perfil" value="rh" />}
              <div className={common.field}>
                <label htmlFor={`${id}-employee`}>Colaborador</label>
                <select id={`${id}-employee`} name="colaborador" key={selectedEmployee?.id ?? ""} defaultValue={selectedEmployee?.id ?? ""} required>
                  <option value="">Selecione um colaborador</option>
                  {employeeOptions.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
                </select>
              </div>
              <button type="submit" className={common.secondary}>Exibir checklist</button>
            </form>
          ) : <p>Nenhum colaborador ativo nesta unidade.</p>}
          {!error && selectedEmployee && <EmployeeChecks checks={checks} />}
        </section>
      )}
      {error && <p role="alert" className={common.storageError}>{error}</p>}
      {!error && !selectedEmployee && !isRH && (
        <section className={layout.panel}><p>O RH precisa vincular sua ficha ativa para liberar o checklist.</p></section>
      )}
      {!error && selectedEmployee && isRH && onRequest && (
        <section className={layout.panel} aria-labelledby={`${id}-new`}>
          <h2 id={`${id}-new`}>Solicitar documento</h2>
          <RequestForm key={selectedEmployee.id} employee={selectedEmployee} disabled={mutationDisabled} onRequest={onRequest} feedback={feedback} />
        </section>
      )}
      <div className={common.feedback} role="status">{message && <p>{message}</p>}</div>
      {!error && selectedEmployee && (
        <section className={layout.panel} aria-labelledby={`${id}-requests`} aria-busy={refreshing}>
          <h2 id={`${id}-requests`}>Documentos solicitados</h2>
          {requests.length === 0 ? <p className={common.empty}>Nenhum documento solicitado.</p> : (
            <ul className={common.list}>
              {requests.map((request) => {
                const correction = request.status === "correcao" ? request.history.findLast((event) => event.kind === "correcao") : null;
                const currentFileId = !preview && (request.status === "enviado" || request.status === "conferido")
                  ? request.history.findLast((event) => event.kind === "enviado")?.fileId ?? undefined
                  : undefined;
                return (
                  <li key={request.id} id={`documento-${request.id}`} className={common.card}>
                    <article>
                      <header className={common.cardHeader}>
                        <div><h3>{request.title}</h3><p>Solicitado em <time dateTime={request.createdAt}>{formatRequestEvent(request.createdAt)}</time></p></div>
                        <span data-status={request.status} className={`${common.badge} ${styles.badge}`}>{admissionStatuses[request.status]}</span>
                      </header>
                      {request.note && <p className={common.reason}>{request.note}</p>}
                      {correction?.note && <p className={styles.correction}><strong>Motivo da correção</strong>{correction.note}</p>}
                      {currentFileId && (
                        <div className={common.actions}>
                          <a className={`${common.secondary} ${styles.download}`} href={`/painel/checklist-admissao/arquivo/${encodeURIComponent(currentFileId)}`}>
                            Baixar arquivo
                          </a>
                        </div>
                      )}
                      {isRH && request.status === "enviado" && onReview && (
                        <ReviewForm request={request} disabled={mutationDisabled} onReview={onReview} feedback={feedback} />
                      )}
                      {!isRH && (request.status === "solicitado" || request.status === "correcao") && onPrepare && onFinalize && (
                        <UploadForm key={request.updatedAt} request={request} disabled={mutationDisabled} prepare={onPrepare} finalize={onFinalize} feedback={feedback} />
                      )}
                      <DocumentHistory request={request} preview={preview} currentFileId={currentFileId} />
                    </article>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </>
  );
}
