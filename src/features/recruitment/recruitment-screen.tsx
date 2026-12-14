"use client";

import { Download } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type FormEvent, type RefObject } from "react";
import layout from "@/features/portal/module-page.module.css";
import common from "@/features/requests/request-screen.module.css";
import { formatRequestEvent } from "@/features/requests/types";
import { uploadPrivateFile } from "@/lib/storage/upload-private-file";
import {
  applicationStatuses,
  maxCandidateEmail,
  maxCandidateName,
  maxCandidateNote,
  maxCandidatePhone,
  maxRecruitmentCvBytes,
  maxRecruitmentCvFileName,
  maxVacancyDescription,
  maxVacancyTitle,
  recruitmentCvBucket,
  recruitmentCvMimeType,
  vacancyStatuses,
  type ApplicationEntry,
  type ApplicationInput,
  type ApplicationStatusInput,
  type CvAttachmentInput,
  type PrepareApplicationResult,
  type RecruitmentResult,
  type VacancyEditInput,
  type VacancyEntry,
  type VacancyInput,
  type VacancyStatusInput,
} from "./types";
import styles from "./recruitment-screen.module.css";

type Props = {
  role: "rh" | "colaborador";
  unitName: string;
  vacancies: VacancyEntry[];
  applications: ApplicationEntry[];
  canApply?: boolean;
  error?: string;
  preview?: boolean;
  onCreateVacancy?: (input: VacancyInput) => Promise<RecruitmentResult>;
  onUpdateVacancy?: (input: VacancyEditInput) => Promise<RecruitmentResult>;
  onChangeVacancy?: (input: VacancyStatusInput) => Promise<RecruitmentResult>;
  onPrepareApplication?: (input: ApplicationInput) => Promise<PrepareApplicationResult>;
  onPrepareCv?: (input: CvAttachmentInput) => Promise<PrepareApplicationResult>;
  onFinalizeCv?: (id: string, path: string) => Promise<RecruitmentResult>;
  onUpdateApplication?: (input: ApplicationStatusInput) => Promise<RecruitmentResult>;
};

type MutationResult = (result: RecruitmentResult) => void;
type FinalizeCv = NonNullable<Props["onFinalizeCv"]>;
type VacancyFields = Pick<VacancyInput, "title" | "description">;
type Draft = { id: string; signature: string; file: File | null };

const uploadError = "Não foi possível concluir o envio do currículo. Tente novamente na candidatura.";
const mutationError = "Não foi possível salvar. Tente novamente.";
const cvAccept = ".pdf,application/pdf";
const pdfSignature = [37, 80, 68, 70, 45];

async function readCv(file: File): Promise<CvAttachmentInput["cv"] | { error: string }> {
  if (!file.size || file.size > maxRecruitmentCvBytes) return { error: "Selecione um PDF de até 10 MiB." };
  const fileName = file.name.trim();
  if (!fileName || fileName.length > maxRecruitmentCvFileName || /[\x00-\x1f\x7f/\\]/.test(fileName)) {
    return { error: "Use um nome de arquivo válido com até 180 caracteres." };
  }
  const header = new Uint8Array(await file.slice(0, pdfSignature.length).arrayBuffer());
  if (!pdfSignature.every((byte, index) => header[index] === byte)) return { error: "Selecione um currículo em PDF válido." };
  return { fileName, mimeType: recruitmentCvMimeType, sizeBytes: file.size };
}

async function submitPreparedCv(prepared: PrepareApplicationResult, id: string, file: File | null, finalize: FinalizeCv, readyMessage: string): Promise<RecruitmentResult> {
  if (!prepared.ok) return prepared;
  if (prepared.ready) return { ok: true, message: readyMessage };
  if (!file) return { ok: false, message: uploadError, refresh: true };

  const uploaded = await uploadPrivateFile(recruitmentCvBucket, prepared.path, prepared.token, file, recruitmentCvMimeType);
  const result = await finalize(id, prepared.path).catch(() => ({ ok: false, message: uploadError }));
  if (result.ok) return result;
  return { ok: false, message: uploaded ? result.message : uploadError, refresh: true };
}

function VacancyEditor({ initial, disabled, onSubmit, onResult, onDismiss }: {
  initial?: VacancyFields;
  disabled: boolean;
  onSubmit: (input: VacancyFields) => Promise<RecruitmentResult>;
  onResult: MutationResult;
  onDismiss?: () => void;
}) {
  const id = useId();
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || submitting.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const title = String(fields.get("title") ?? "").trim();
    const description = String(fields.get("description") ?? "").trim();
    if (!title || title.length > maxVacancyTitle || !description || description.length > maxVacancyDescription) {
      setError("Informe o título e a descrição da vaga.");
      return;
    }

    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await onSubmit({ title, description });
      if (result.ok) {
        if (initial) onDismiss?.();
        else form.reset();
      } else {
        setError(result.message);
      }
      onResult(result);
    } catch {
      setError(mutationError);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <form method="post" onSubmit={submit} className={initial ? common.confirm : common.form}>
      <fieldset className={common.fields} disabled={disabled || busy}>
        {initial && <legend>Editar vaga</legend>}
        <div className={common.field}>
          <label htmlFor={`${id}-title`}>Título da vaga</label>
          <input id={`${id}-title`} name="title" defaultValue={initial?.title} maxLength={maxVacancyTitle} required />
        </div>
        <div className={common.field}>
          <label htmlFor={`${id}-description`}>Descrição da vaga</label>
          <textarea id={`${id}-description`} name="description" defaultValue={initial?.description} rows={4} maxLength={maxVacancyDescription} required />
        </div>
        {error && <p role="alert" className={common.error}>{error}</p>}
        <div className={styles.actions}>
          <button type="submit" className={common.primary}>{busy ? "Salvando…" : initial ? "Salvar alterações" : "Publicar vaga"}</button>
          {onDismiss && <button type="button" className={common.secondary} onClick={onDismiss}>Voltar</button>}
        </div>
      </fieldset>
    </form>
  );
}

function CvField({ id, fileField, optional, onChange }: {
  id: string;
  fileField: RefObject<HTMLInputElement | null>;
  optional?: boolean;
  onChange?: () => void;
}) {
  return (
    <div className={common.field}>
      <label htmlFor={id}>Currículo em PDF{optional && <> <span>(opcional)</span></>}</label>
      <input ref={fileField} id={id} type="file" className={styles.fileInput} accept={cvAccept} aria-describedby={`${id}-help`} required={!optional} onChange={onChange} />
      <small id={`${id}-help`} className={styles.fileHelp}>Até 10 MiB.</small>
    </div>
  );
}

function ApplicationForm({ vacancyId, vacancies, disabled, prepare, finalize, onResult, onDismiss }: {
  vacancyId?: string;
  vacancies: VacancyEntry[];
  disabled: boolean;
  prepare: NonNullable<Props["onPrepareApplication"]>;
  finalize: FinalizeCv;
  onResult: MutationResult;
  onDismiss?: () => void;
}) {
  const id = useId();
  const fileField = useRef<HTMLInputElement>(null);
  const draft = useRef<Draft | null>(null);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const external = !vacancyId;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || disabled) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const selectedVacancy = vacancyId ?? String(fields.get("vacancyId") ?? "");
    const name = external ? String(fields.get("name") ?? "").trim() : undefined;
    const email = external ? String(fields.get("email") ?? "").trim() : undefined;
    const phone = external ? String(fields.get("phone") ?? "").trim() : undefined;
    const note = String(fields.get("note") ?? "").trim();
    const file = fileField.current?.files?.[0] ?? null;
    if (!selectedVacancy || (external && (!vacancies.some((vacancy) => vacancy.id === selectedVacancy) || !name))) {
      setError("Informe a vaga e o nome do candidato.");
      return;
    }
    if ((name?.length ?? 0) > maxCandidateName || (email?.length ?? 0) > maxCandidateEmail ||
        (phone?.length ?? 0) > maxCandidatePhone || note.length > maxCandidateNote) {
      setError("Confira o tamanho dos dados da candidatura.");
      return;
    }

    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const cv = file ? await readCv(file) : undefined;
      if (cv && "error" in cv) {
        setError(cv.error);
        return;
      }
      const signature = JSON.stringify([selectedVacancy, name, email, phone, note, cv]);
      const application = draft.current?.signature === signature && draft.current.file === file
        ? draft.current
        : { id: crypto.randomUUID(), signature, file };
      draft.current = application;
      const prepared = await prepare({ id: application.id, vacancyId: selectedVacancy, name, email, phone, note, cv });
      const result = await submitPreparedCv(prepared, application.id, file, finalize, external ? "Candidato cadastrado." : "Candidatura enviada.");
      if (result.ok) {
        draft.current = null;
        form.reset();
        onDismiss?.();
      } else {
        setError(result.message);
      }
      onResult(result);
    } catch {
      setError(mutationError);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  if (external && vacancies.length === 0) return <p>Publique uma vaga para cadastrar candidatos.</p>;

  return (
    <form method="post" onSubmit={submit} className={external ? common.form : common.confirm} aria-busy={busy}>
      <fieldset className={common.fields} disabled={disabled || busy}>
        {!external && <legend>Enviar candidatura</legend>}
        {external && (
          <div className={styles.fieldsGrid}>
            <div className={common.field}>
              <label htmlFor={`${id}-vacancy`}>Vaga</label>
              <select id={`${id}-vacancy`} name="vacancyId" defaultValue="" required>
                <option value="">Selecione uma vaga</option>
                {vacancies.map((vacancy) => <option key={vacancy.id} value={vacancy.id}>{vacancy.title}</option>)}
              </select>
            </div>
            <div className={common.field}>
              <label htmlFor={`${id}-name`}>Nome do candidato</label>
              <input id={`${id}-name`} name="name" maxLength={maxCandidateName} required />
            </div>
            <div className={common.field}>
              <label htmlFor={`${id}-email`}>E-mail <span>(opcional)</span></label>
              <input id={`${id}-email`} name="email" type="email" maxLength={maxCandidateEmail} />
            </div>
            <div className={common.field}>
              <label htmlFor={`${id}-phone`}>Telefone <span>(opcional)</span></label>
              <input id={`${id}-phone`} name="phone" type="tel" maxLength={maxCandidatePhone} />
            </div>
          </div>
        )}
        <div className={common.field}>
          <label htmlFor={`${id}-note`}>Observação <span>(opcional)</span></label>
          <textarea id={`${id}-note`} name="note" rows={2} maxLength={maxCandidateNote} />
        </div>
        <CvField id={`${id}-cv`} fileField={fileField} optional onChange={() => { draft.current = null; }} />
        {error && <p role="alert" className={common.error}>{error}</p>}
        <div className={styles.actions}>
          <button type="submit" className={common.primary}>{busy ? "Enviando…" : external ? "Cadastrar candidato" : "Enviar candidatura"}</button>
          {onDismiss && <button type="button" className={common.secondary} onClick={onDismiss}>Voltar</button>}
        </div>
      </fieldset>
    </form>
  );
}

function VacancyCard({ vacancy, role, applied, disabled, onUpdate, onChange, prepare, finalize, onResult }: {
  vacancy: VacancyEntry;
  role: Props["role"];
  applied: boolean;
  disabled: boolean;
  onUpdate: Props["onUpdateVacancy"];
  onChange: Props["onChangeVacancy"];
  prepare: Props["onPrepareApplication"];
  finalize: Props["onFinalizeCv"];
  onResult: MutationResult;
}) {
  const [editing, setEditing] = useState<VacancyEntry | null>(null);
  const [confirmation, setConfirmation] = useState<VacancyStatusInput | null>(null);
  const [applying, setApplying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isRH = role === "rh";
  const isOpen = vacancy.status === "aberto";
  const canApply = !isRH && isOpen && !applied && prepare && finalize;

  async function confirm() {
    if (!confirmation || !onChange || disabled || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await onChange(confirmation);
      if (result.ok || result.refresh) setConfirmation(null);
      else setError(result.message);
      onResult(result);
    } catch {
      setError(mutationError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className={common.card}>
      <article>
        <header className={common.cardHeader}>
          <div>
            <h3>{vacancy.title}</h3>
            <p>Publicada em <time dateTime={vacancy.createdAt}>{formatRequestEvent(vacancy.createdAt)}</time></p>
          </div>
          {(isRH || !isOpen) && <span className={`${common.badge} ${styles.badge}`} data-status={vacancy.status}>{vacancyStatuses[vacancy.status]}</span>}
        </header>
        <p className={styles.description}>{vacancy.description}</p>
        {isRH && (onUpdate || onChange) && (
          <div className={common.actions}>
            {onUpdate && <button type="button" className={common.secondary} disabled={disabled || busy} onClick={() => { setEditing(vacancy); setConfirmation(null); }}>Editar vaga</button>}
            {onChange && (
              <button type="button" className={common.secondary} disabled={disabled || busy} onClick={() => {
                setConfirmation({ id: vacancy.id, status: isOpen ? "encerrado" : "aberto", updatedAt: vacancy.updatedAt });
                setEditing(null);
                setError("");
              }}>
                {isOpen ? "Encerrar vaga" : "Reabrir vaga"}
              </button>
            )}
          </div>
        )}
        {editing && onUpdate && (
          <VacancyEditor
            initial={editing}
            disabled={disabled}
            onSubmit={(input) => onUpdate({ ...input, id: editing.id, updatedAt: editing.updatedAt })}
            onResult={onResult}
            onDismiss={() => setEditing(null)}
          />
        )}
        {confirmation && (
          <div className={common.confirm}>
            <p>{confirmation.status === "encerrado" ? "Encerrar a vaga bloqueia novas candidaturas." : "Reabrir a vaga permite receber novas candidaturas."}</p>
            {error && <p role="alert" className={common.error}>{error}</p>}
            <div className={common.actions}>
              <button type="button" className={confirmation.status === "encerrado" ? common.danger : common.primary} disabled={disabled || busy} onClick={confirm}>
                {busy ? "Salvando…" : confirmation.status === "encerrado" ? "Confirmar encerramento" : "Confirmar reabertura"}
              </button>
              <button type="button" className={common.secondary} disabled={disabled || busy} onClick={() => setConfirmation(null)}>Voltar</button>
            </div>
          </div>
        )}
        {!isRH && applied && <p className={styles.detail}>Candidatura registrada</p>}
        {canApply && !applying && (
          <div className={common.actions}><button type="button" className={common.primary} disabled={disabled} onClick={() => setApplying(true)}>Candidatar-se</button></div>
        )}
        {canApply && applying && prepare && finalize && (
          <ApplicationForm
            vacancyId={vacancy.id}
            vacancies={[]}
            prepare={prepare}
            finalize={finalize}
            disabled={disabled}
            onResult={onResult}
            onDismiss={() => setApplying(false)}
          />
        )}
      </article>
    </li>
  );
}

function ApplicationStatusForm({ application, disabled, onUpdate, onResult }: {
  application: ApplicationEntry;
  disabled: boolean;
  onUpdate: NonNullable<Props["onUpdateApplication"]>;
  onResult: MutationResult;
}) {
  const id = useId();
  const [status, setStatus] = useState(application.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || busy || status === application.status) return;
    setBusy(true);
    setError("");
    try {
      const result = await onUpdate({ id: application.id, status, expectedStatus: application.status, updatedAt: application.updatedAt });
      if (!result.ok) setError(result.message);
      onResult(result);
    } catch {
      setError(mutationError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form method="post" onSubmit={submit} className={styles.filters}>
      <div className={common.field}>
        <label htmlFor={id}>Situação da candidatura</label>
        <select id={id} value={status} onChange={(event) => setStatus(event.target.value as ApplicationEntry["status"])} disabled={disabled || busy}>
          {Object.entries(applicationStatuses).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
        </select>
      </div>
      <button type="submit" className={common.secondary} disabled={disabled || busy || status === application.status}>{busy ? "Salvando…" : "Salvar situação"}</button>
      {error && <p role="alert" className={common.error}>{error}</p>}
    </form>
  );
}

function CvAttachmentForm({ applicationId, disabled, prepare, finalize, onResult }: {
  applicationId: string;
  disabled: boolean;
  prepare: NonNullable<Props["onPrepareCv"]>;
  finalize: FinalizeCv;
  onResult: MutationResult;
}) {
  const id = useId();
  const fileField = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || submitting.current) return;
    const file = fileField.current?.files?.[0];
    if (!file) {
      setError("Selecione o currículo em PDF.");
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const cv = await readCv(file);
      if ("error" in cv) {
        setError(cv.error);
        return;
      }
      const result = await submitPreparedCv(await prepare({ id: applicationId, cv }), applicationId, file, finalize, "Currículo anexado.");
      if (result.ok) setExpanded(false);
      else setError(result.message);
      onResult(result);
    } catch {
      setError(uploadError);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  if (!expanded) {
    return <div className={common.actions}><button type="button" className={common.secondary} disabled={disabled} onClick={() => setExpanded(true)}>Anexar currículo</button></div>;
  }
  return (
    <form method="post" onSubmit={submit} className={common.confirm}>
      <fieldset disabled={disabled || busy} className={common.fields}>
        <legend>Anexar currículo</legend>
        <CvField id={`${id}-cv`} fileField={fileField} />
        {error && <p role="alert" className={common.error}>{error}</p>}
        <div className={styles.actions}>
          <button type="submit" className={common.primary}>{busy ? "Enviando…" : "Enviar currículo"}</button>
          <button type="button" className={common.secondary} onClick={() => { setExpanded(false); setError(""); }}>Voltar</button>
        </div>
      </fieldset>
    </form>
  );
}

function ApplicationsPanel({ role, applications, disabled, preview, onUpdate, prepareCv, finalize, onResult }: {
  role: Props["role"];
  applications: ApplicationEntry[];
  disabled: boolean;
  preview?: boolean;
  onUpdate: Props["onUpdateApplication"];
  prepareCv: Props["onPrepareCv"];
  finalize: Props["onFinalizeCv"];
  onResult: MutationResult;
}) {
  const id = useId();
  const [status, setStatus] = useState<ApplicationEntry["status"] | "todas">("todas");
  const [vacancyId, setVacancyId] = useState("");
  const isRH = role === "rh";
  const vacancyOptions = [...new Map(applications.map(({ vacancyId, vacancyTitle }) => [vacancyId, vacancyTitle]))];
  const filtered = status !== "todas" || Boolean(vacancyId);
  const visible = applications.filter((application) => (status === "todas" || application.status === status) &&
    (!vacancyId || application.vacancyId === vacancyId));

  return (
    <section className={layout.panel} aria-labelledby={`${id}-title`} aria-busy={disabled}>
      <h2 id={`${id}-title`}>{isRH ? "Candidaturas da unidade" : "Minhas candidaturas"}</h2>
      <div className={styles.filters}>
        <div className={common.field}>
          <label htmlFor={`${id}-status`}>Situação</label>
          <select id={`${id}-status`} value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
            <option value="todas">Todas</option>
            {Object.entries(applicationStatuses).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
          </select>
        </div>
        {isRH && (
          <div className={common.field}>
            <label htmlFor={`${id}-job`}>Vaga</label>
            <select id={`${id}-job`} value={vacancyId} onChange={(event) => setVacancyId(event.target.value)}>
              <option value="">Todas</option>
              {vacancyOptions.map(([vacancyId, title]) => <option key={vacancyId} value={vacancyId}>{title}</option>)}
            </select>
          </div>
        )}
        {filtered && <button type="button" className={common.secondary} onClick={() => { setStatus("todas"); setVacancyId(""); }}>Limpar filtros</button>}
      </div>
      {visible.length === 0 ? (
        <p className={common.empty}>{filtered ? "Nenhuma candidatura corresponde aos filtros." : "Nenhuma candidatura registrada."}</p>
      ) : (
        <ul className={common.list}>
          {visible.map((application) => (
            <li key={application.id} className={common.card}>
              <article>
                <header className={common.cardHeader}>
                  <div>
                    <h3>{isRH ? application.name : application.vacancyTitle}</h3>
                    {isRH && <p>{application.vacancyTitle} · {application.employeeId ? "Interna" : "Externa"}</p>}
                  </div>
                  <span className={`${common.badge} ${styles.badge}`} data-status={application.status}>{applicationStatuses[application.status]}</span>
                </header>
                {isRH && (application.email || application.phone) && <p className={styles.detail}>{[application.email, application.phone].filter(Boolean).join(" · ")}</p>}
                {application.note && <p className={styles.description}>{application.note}</p>}
                <p className={styles.detail}>Registrada em <time dateTime={application.createdAt}>{formatRequestEvent(application.createdAt)}</time>{isRH && <> por {application.createdByName}</>}</p>
                {application.updatedAt !== application.createdAt && (
                  <p className={styles.detail}>Atualizada em <time dateTime={application.updatedAt}>{formatRequestEvent(application.updatedAt)}</time></p>
                )}
                {application.cvAvailableAt ? (
                  <div className={common.actions}>
                    {preview ? <span className={styles.detail}>Currículo disponível</span> : (
                      <a className={`${common.secondary} ${styles.download}`} href={`/painel/curriculos-e-vagas/arquivo/${encodeURIComponent(application.id)}`}>
                        <Download size={17} aria-hidden="true" /> Baixar currículo
                      </a>
                    )}
                  </div>
                ) : (
                  <>
                    {application.cvFileName && <p className={styles.detail}>Envio do currículo pendente.</p>}
                    {prepareCv && finalize && (isRH ? !application.employeeId : Boolean(application.employeeId)) && (
                      <CvAttachmentForm applicationId={application.id} disabled={disabled} prepare={prepareCv} finalize={finalize} onResult={onResult} />
                    )}
                  </>
                )}
                {isRH && onUpdate && <ApplicationStatusForm key={application.updatedAt} application={application} disabled={disabled} onUpdate={onUpdate} onResult={onResult} />}
              </article>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function RecruitmentScreen({
  role, unitName, vacancies, applications, canApply, error, preview, onCreateVacancy, onUpdateVacancy, onChangeVacancy,
  onPrepareApplication, onPrepareCv, onFinalizeCv, onUpdateApplication,
}: Props) {
  const router = useRouter();
  const id = useId();
  const [refreshing, startRefreshing] = useTransition();
  const [interactive, setInteractive] = useState(false);
  useEffect(() => { setInteractive(true); }, []);
  const actionsDisabled = !interactive || refreshing;
  const [message, setMessage] = useState("");
  const creating = useRef<{ id: string; signature: string } | null>(null);
  const isRH = role === "rh";
  const openVacancies = vacancies.filter((vacancy) => vacancy.status === "aberto");
  const visible = isRH ? vacancies : openVacancies;
  const appliedVacancies = new Set(applications.map(({ vacancyId }) => vacancyId));
  const closedAppliedVacancies = vacancies.filter(({ id, status }) => status === "encerrado" && appliedVacancies.has(id));
  const allowWorkerActions = canApply !== false;

  function showResult(result: RecruitmentResult) {
    setMessage(result.ok || result.refresh ? result.message : "");
    if (result.ok || result.refresh) startRefreshing(() => router.refresh());
  }

  async function createVacancy(fields: VacancyFields) {
    if (!onCreateVacancy) return { ok: false, message: mutationError };
    const signature = JSON.stringify([fields.title, fields.description]);
    const vacancyId = creating.current?.signature === signature ? creating.current.id : crypto.randomUUID();
    creating.current = { id: vacancyId, signature };
    const result = await onCreateVacancy({ id: vacancyId, ...fields });
    if (result.ok) creating.current = null;
    return result;
  }

  return (
    <>
      {error && <p role="alert" className={common.storageError}>{error}</p>}
      {isRH && onCreateVacancy && (
        <section className={layout.panel} aria-labelledby={`${id}-new-job`}>
          <h2 id={`${id}-new-job`}>Publicar nova vaga</h2>
          <VacancyEditor disabled={actionsDisabled || Boolean(error)} onSubmit={createVacancy} onResult={showResult} />
        </section>
      )}
      <div className={common.feedback} role="status">{message && <p>{message}</p>}</div>
      {!error && (
        <>
          <section className={layout.panel} aria-labelledby={`${id}-jobs`} aria-busy={refreshing}>
            <h2 id={`${id}-jobs`}>{isRH ? "Vagas da unidade" : "Vagas abertas"}</h2>
            {!isRH && !preview && !allowWorkerActions && (
              <p>Peça ao RH para vincular seu perfil a uma ficha de colaborador ativa desta unidade.</p>
            )}
            {visible.length === 0 ? <p className={common.empty}>{isRH ? "Nenhuma vaga registrada nesta unidade." : "Nenhuma vaga aberta nesta unidade."}</p> : (
              <ul className={common.list} aria-label={`Vagas de ${unitName}`}>
                {visible.map((vacancy) => (
                  <VacancyCard key={vacancy.id} vacancy={vacancy} role={role} applied={appliedVacancies.has(vacancy.id)} disabled={actionsDisabled}
                    onUpdate={onUpdateVacancy} onChange={onChangeVacancy} prepare={allowWorkerActions ? onPrepareApplication : undefined}
                    finalize={onFinalizeCv} onResult={showResult} />
                ))}
              </ul>
            )}
          </section>
          {isRH && onPrepareApplication && onFinalizeCv && (
            <section className={layout.panel} aria-labelledby={`${id}-external`}>
              <h2 id={`${id}-external`}>Cadastrar candidato externo</h2>
              <ApplicationForm vacancies={openVacancies} prepare={onPrepareApplication} finalize={onFinalizeCv} disabled={actionsDisabled} onResult={showResult} />
            </section>
          )}
          <ApplicationsPanel role={role} applications={applications} disabled={actionsDisabled} preview={preview}
            onUpdate={onUpdateApplication} prepareCv={isRH || allowWorkerActions ? onPrepareCv : undefined} finalize={onFinalizeCv} onResult={showResult} />
          {!isRH && closedAppliedVacancies.length > 0 && (
            <details className={`${layout.panel} ${styles.closedJobs}`}>
              <summary>Vagas encerradas das minhas candidaturas</summary>
              <ul className={common.list}>
                {closedAppliedVacancies.map((vacancy) => (
                  <VacancyCard key={vacancy.id} vacancy={vacancy} role={role} applied disabled={actionsDisabled}
                    onUpdate={undefined} onChange={undefined} prepare={undefined} finalize={undefined} onResult={showResult} />
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </>
  );
}
