"use client";

import { createClient } from "@supabase/supabase-js";
import { Download } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import layout from "@/features/portal/module-page.module.css";
import common from "@/features/requests/request-screen.module.css";
import { formatRequestEvent } from "@/features/requests/types";
import { getSupabaseConfig } from "@/lib/auth/config";
import {
  documentBucket,
  documentCategories,
  documentMimeTypes,
  maxDocumentBytes,
  type DocumentCategory,
  type DocumentEmployee,
  type DocumentEntry,
  type DocumentResult,
  type DocumentUploadInput,
  type PrepareDocumentResult,
} from "./types";
import styles from "./document-screen.module.css";

type Props = {
  role: "rh" | "colaborador";
  entries: DocumentEntry[];
  employees: DocumentEmployee[];
  error?: string;
  onPrepare?: (input: DocumentUploadInput) => Promise<PrepareDocumentResult>;
  onFinalize?: (id: string) => Promise<DocumentResult>;
};

type UploadAttempt = { id: string; file: File; signature: string };
type UploadPhase = keyof typeof uploadLabels;

const uploadLabels = {
  preparing: "Preparando envio…",
  uploading: "Enviando arquivo…",
  publishing: "Disponibilizando documento…",
};
const formats = [
  { mimeType: "application/pdf", start: [37, 80, 68, 70, 45] },
  { mimeType: "image/jpeg", start: [255, 216, 255] },
  { mimeType: "image/png", start: [137, 80, 78, 71, 13, 10, 26, 10] },
] as const;
const maxTitleLength = 120;
const maxFileNameLength = 180;
const uploadError = "Não foi possível concluir o envio. Tente novamente.";
const availableMessage = "Documento disponibilizado para o colaborador.";
const numberFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

function isCategory(input: unknown): input is DocumentCategory {
  return typeof input === "string" && Object.hasOwn(documentCategories, input);
}

async function getDocumentMimeType(file: File) {
  const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  return formats.find(({ start }) => start.every((byte, index) => header[index] === byte))?.mimeType;
}

function fileSizeLabel(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${numberFormat.format(bytes / 1024)} KiB`;
  return `${numberFormat.format(bytes / (1024 ** 2))} MiB`;
}

function DocumentUploadForm({ employees, disabled, onPrepare, onFinalize, onComplete }: {
  employees: DocumentEmployee[];
  disabled: boolean;
  onPrepare: NonNullable<Props["onPrepare"]>;
  onFinalize: NonNullable<Props["onFinalize"]>;
  onComplete: (message: string) => void;
}) {
  const id = useId();
  const fileField = useRef<HTMLInputElement>(null);
  const attempt = useRef<UploadAttempt | null>(null);
  const submitting = useRef(false);
  const [phase, setPhase] = useState<UploadPhase | null>(null);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || disabled) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const employeeId = String(fields.get("employeeId") ?? "");
    const title = String(fields.get("title") ?? "").trim();
    const category = fields.get("category");
    const file = fileField.current?.files?.[0];

    if (!employees.some((employee) => employee.id === employeeId) || !title || title.length > maxTitleLength || !isCategory(category)) {
      setError("Informe o colaborador, o título e a categoria do documento.");
      return;
    }
    if (!file || !file.size || file.size > maxDocumentBytes) {
      setError("Selecione um arquivo de até 10 MiB.");
      return;
    }
    if (!file.name.trim() || file.name.trim().length > maxFileNameLength) {
      setError("Use um nome de arquivo de até 180 caracteres.");
      return;
    }
    const config = getSupabaseConfig();
    if (!config) {
      setError("O serviço de arquivos está indisponível. Tente novamente.");
      return;
    }

    function complete(message: string) {
      attempt.current = null;
      form.reset();
      onComplete(message);
    }

    submitting.current = true;
    setPhase("preparing");
    setError("");

    try {
      const mimeType = await getDocumentMimeType(file);
      if (!mimeType || !documentMimeTypes.includes(mimeType)) {
        setError("Selecione um arquivo válido em PDF, JPG ou PNG.");
        return;
      }

      const fileName = file.name.trim();
      const signature = JSON.stringify([employeeId, title, category, fileName, mimeType, file.size]);
      const upload = attempt.current?.signature === signature && attempt.current.file === file
        ? attempt.current
        : { id: crypto.randomUUID(), file, signature };
      attempt.current = upload;

      // Preparing the same upload checks for an already completed object before issuing a new token.
      const prepared = await onPrepare({ id: upload.id, employeeId, title, category, fileName, mimeType, sizeBytes: file.size });
      if (!prepared.ok) {
        setError(prepared.message);
        return;
      }
      if (prepared.ready) {
        complete(availableMessage);
        return;
      }

      const client = createClient(config.url, config.key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const payload = file.type === mimeType ? file : file.slice(0, file.size, mimeType);

      setPhase("uploading");
      const { error: storageError } = await client.storage
        .from(documentBucket)
        .uploadToSignedUrl(prepared.path, prepared.token, payload, { contentType: mimeType, cacheControl: "0" });

      setPhase("publishing");
      const result = await onFinalize(upload.id);
      if (result.ok) complete(result.message);
      else setError(storageError ? uploadError : result.message);
    } catch {
      setError(uploadError);
    } finally {
      submitting.current = false;
      setPhase(null);
    }
  }

  return (
    <section className={layout.panel} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Disponibilizar documento</h2>
      {employees.length === 0 ? (
        <p>Cadastre um colaborador ativo nesta unidade para enviar documentos.</p>
      ) : (
        <form onSubmit={submit} className={common.form} aria-busy={Boolean(phase)}>
          <fieldset disabled={disabled || Boolean(phase)} className={common.fields}>
            <div className={styles.fieldsGrid}>
              <div className={common.field}>
                <label htmlFor={`${id}-employee`}>Colaborador</label>
                <select id={`${id}-employee`} name="employeeId" defaultValue="" required>
                  <option value="">Selecione um colaborador</option>
                  {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
                </select>
              </div>
              <div className={common.field}>
                <label htmlFor={`${id}-category`}>Categoria</label>
                <select id={`${id}-category`} name="category" defaultValue="" required>
                  <option value="">Selecione uma categoria</option>
                  {Object.entries(documentCategories).map(([category, label]) => <option key={category} value={category}>{label}</option>)}
                </select>
              </div>
            </div>
            <div className={common.field}>
              <label htmlFor={`${id}-document-title`}>Título do documento</label>
              <input id={`${id}-document-title`} name="title" maxLength={maxTitleLength} required />
            </div>
            <div className={common.field}>
              <label htmlFor={`${id}-file`}>Arquivo</label>
              <input
                ref={fileField}
                className={styles.fileInput}
                id={`${id}-file`}
                type="file"
                accept={`.pdf,.jpg,.jpeg,.png,${documentMimeTypes.join(",")}`}
                aria-describedby={`${id}-formats`}
                onChange={() => { attempt.current = null; }}
                required
              />
              <small id={`${id}-formats`} className={styles.fileHelp}>PDF, JPG ou PNG de até 10 MiB.</small>
            </div>
            {error && <p role="alert" className={common.error}>{error}</p>}
            <button type="submit" className={common.primary}>{phase ? uploadLabels[phase] : "Enviar documento"}</button>
          </fieldset>
        </form>
      )}
    </section>
  );
}

function DocumentList({ role, entries, employees, refreshing }: Pick<Props, "role" | "entries" | "employees"> & { refreshing: boolean }) {
  const id = useId();
  const [category, setCategory] = useState<DocumentCategory | "todas">("todas");
  const [employeeId, setEmployeeId] = useState("");
  const names = new Map(entries.map((entry) => [entry.employeeId, entry.employeeName]));
  for (const employee of employees) names.set(employee.id, employee.name);
  const employeeOptions = [...names].sort(([, first], [, second]) => first.localeCompare(second, "pt-BR"));
  const filtered = category !== "todas" || Boolean(employeeId);
  const visible = entries.filter((entry) =>
    (category === "todas" || entry.category === category) && (!employeeId || entry.employeeId === employeeId),
  );

  return (
    <section className={layout.panel} aria-labelledby={`${id}-title`} aria-busy={refreshing}>
      <h2 id={`${id}-title`}>{role === "rh" ? "Documentos da unidade" : "Documentos disponíveis"}</h2>
      <div className={styles.filters}>
        <div className={common.field}>
          <label htmlFor={`${id}-category`}>Categoria</label>
          <select id={`${id}-category`} value={category} onChange={(event) => {
            const selected = event.target.value;
            setCategory(isCategory(selected) ? selected : "todas");
          }}>
            <option value="todas">Todas</option>
            {Object.entries(documentCategories).map(([category, label]) => <option key={category} value={category}>{label}</option>)}
          </select>
        </div>
        {role === "rh" && (
          <div className={common.field}>
            <label htmlFor={`${id}-person`}>Colaborador</label>
            <select id={`${id}-person`} value={employeeId} onChange={(event) => setEmployeeId(event.target.value)}>
              <option value="">Todos</option>
              {employeeOptions.map(([employeeId, name]) => <option key={employeeId} value={employeeId}>{name}</option>)}
            </select>
          </div>
        )}
        {filtered && <button type="button" className={common.secondary} onClick={() => { setCategory("todas"); setEmployeeId(""); }}>Limpar filtros</button>}
      </div>
      {visible.length === 0 ? (
        <p className={common.empty}>{filtered ? "Nenhum documento corresponde aos filtros." : "Nenhum documento disponível."}</p>
      ) : (
        <ul className={common.list}>
          {visible.map((entry) => (
            <li key={entry.id} className={common.card}>
              <article>
                <header className={common.cardHeader}>
                  <div>
                    <h3>{entry.title}</h3>
                    <p>{documentCategories[entry.category]}{role === "rh" && <> · {entry.employeeName}</>}</p>
                  </div>
                </header>
                <p className={styles.fileDetails}>{entry.fileName} · {fileSizeLabel(entry.sizeBytes)}</p>
                <p className={styles.fileDetails}>
                  Disponibilizado em <time dateTime={entry.availableAt}>{formatRequestEvent(entry.availableAt)}</time>{role === "rh" && <> por {entry.createdByName}</>}
                </p>
                <div className={common.actions}>
                  <a className={`${common.secondary} ${styles.download}`} href={`/painel/documentos/arquivo/${encodeURIComponent(entry.id)}`}>
                    <Download size={17} aria-hidden="true" /> Baixar arquivo
                  </a>
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function DocumentScreen({ role, entries, employees, error, onPrepare, onFinalize }: Props) {
  const router = useRouter();
  const [refreshing, startRefreshing] = useTransition();
  const [message, setMessage] = useState("");

  function showResult(result: string) {
    setMessage(result);
    startRefreshing(() => router.refresh());
  }

  return (
    <>
      {error && <p role="alert" className={common.storageError}>{error}</p>}
      {role === "rh" && onPrepare && onFinalize && (
        <DocumentUploadForm employees={employees} disabled={refreshing || Boolean(error)} onPrepare={onPrepare} onFinalize={onFinalize} onComplete={showResult} />
      )}
      <div className={common.feedback} role="status">{message && <p>{message}</p>}</div>
      {!error && <DocumentList role={role} entries={entries} employees={employees} refreshing={refreshing} />}
    </>
  );
}
