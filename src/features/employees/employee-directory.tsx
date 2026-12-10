"use client";

import Link from "next/link";
import { CalendarRange, ChevronDown, Clock3, Hourglass, Pencil, Plus, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import layout from "@/features/portal/module-page.module.css";
import people from "@/features/portal/people.module.css";
import { employeeFieldLimits, type EmployeeActionResult, type EmployeeEntry, type EmployeeFields, type EmployeeProfile, type SaveEmployeeInput } from "./types";
import styles from "./employee-directory.module.css";

type Props = {
  entries: EmployeeEntry[];
  availableProfiles: EmployeeProfile[];
  unitName: string;
  onSave: (input: SaveEmployeeInput) => Promise<EmployeeActionResult>;
  error?: string;
};

type EmployeeDraft = Omit<EmployeeFields, "weeklyMinutes"> & { weeklyTime: string };
type Status = "all" | "active" | "inactive";
type OpenEditor = { entry: EmployeeEntry | null };

const textFields = [
  { key: "fullName", label: "Nome completo" },
  { key: "registrationNumber", label: "Matrícula" },
  { key: "jobTitle", label: "Cargo" },
  { key: "department", label: "Setor" },
  { key: "employmentType", label: "Tipo de vínculo" },
  { key: "supervisorName", label: "Gestor responsável" },
] as const;

const nameOrder = new Intl.Collator("pt-BR", { sensitivity: "base", numeric: true });
const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "UTC" });

function normalize(value: string) {
  return value.trim().normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");
}

function formatWeeklyTime(minutes: number | null | undefined) {
  if (minutes == null) return "";
  const hours = String(Math.floor(minutes / 60)).padStart(2, "0");
  return `${hours}:${String(minutes % 60).padStart(2, "0")}`;
}

function getDraft(entry: EmployeeEntry | null): EmployeeDraft {
  return {
    fullName: entry?.fullName ?? "",
    registrationNumber: entry?.registrationNumber ?? "",
    jobTitle: entry?.jobTitle ?? "",
    department: entry?.department ?? "",
    employmentType: entry?.employmentType ?? "",
    supervisorName: entry?.supervisorName ?? "",
    admissionDate: entry?.admissionDate ?? "",
    weeklyTime: formatWeeklyTime(entry?.weeklyMinutes),
    active: entry?.active ?? true,
  };
}

function parseWeeklyTime(value: string): number | null {
  const hoursAndMinutes = /^(\d{1,3}):([0-5]\d)$/.exec(value);
  if (!hoursAndMinutes) return null;
  const minutes = Number(hoursAndMinutes[1]) * 60 + Number(hoursAndMinutes[2]);
  return minutes >= 1 && minutes <= 10080 ? minutes : null;
}

function getHubProfileLabel(entry: EmployeeEntry) {
  if (!entry.profileId) return "Sem vínculo";
  if (entry.profileActive === undefined) return "Perfil indisponível nesta unidade";
  const name = entry.profileName ?? entry.fullName;
  return `${name} · ${entry.profileActive ? "Ativo" : "Inativo"}`;
}

function EmployeeFacts({ entry, unitName }: { entry: EmployeeEntry; unitName: string }) {
  const status = entry.active ? "Ativo" : "Inativo";
  const isRH = entry.profileRole === "rh";
  const fields = textFields.slice(1).map(({ key, label }) => ({ label, value: entry[key] }));

  return (
    <dl className={people.facts}>
      <div><dt>Nome completo</dt><dd>{entry.fullName}</dd></div>
      <div><dt>Unidade</dt><dd>{unitName}</dd></div>
      <div><dt>Situação</dt><dd>{status}</dd></div>
      {isRH ? <div><dt>Perfil de acesso</dt><dd>RH</dd></div> : (
        <>
          {fields.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value || "A preencher"}</dd></div>)}
          <div><dt>Data de admissão</dt><dd>{entry.admissionDate ? dateFormat.format(new Date(`${entry.admissionDate}T12:00:00Z`)) : "A preencher"}</dd></div>
          <div><dt>Carga semanal</dt><dd>{formatWeeklyTime(entry.weeklyMinutes) || "A preencher"}</dd></div>
          <div><dt>Perfil do Hub</dt><dd>{getHubProfileLabel(entry)}</dd></div>
        </>
      )}
    </dl>
  );
}

function EmployeeEditor({ entry, latestEntry, availableProfiles, unitName, onSave, onClose, onSaved }: Pick<Props, "availableProfiles" | "unitName" | "onSave"> & {
  entry: EmployeeEntry | null;
  latestEntry?: EmployeeEntry;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const router = useRouter();
  const id = useId();
  const nameInput = useRef<HTMLInputElement>(null);
  const newId = useRef<string | null>(null);
  const submitting = useRef(false);
  const [source, setSource] = useState(entry);
  const [draft, setDraft] = useState(() => getDraft(entry));
  const [profileId, setProfileId] = useState(entry?.profileId ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const newerEntry = latestEntry && source && (
    latestEntry.id !== source.id || latestEntry.updatedAt !== source.updatedAt || latestEntry.profileId !== source.profileId
  ) ? latestEntry : undefined;
  const unavailableProfile = Boolean(profileId && !source?.profileId && !availableProfiles.some((item) => item.id === profileId));

  useEffect(() => nameInput.current?.focus(), []);

  function update<Key extends keyof EmployeeDraft>(key: Key, value: EmployeeDraft[Key]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function keepChanges() {
    if (!newerEntry) return;
    const base = getDraft(source);
    const next = getDraft(newerEntry);
    const keys = Object.keys(next) as (keyof EmployeeDraft)[];
    setDraft((current) => {
      const changedFields = keys.filter((key) => current[key] !== base[key]);
      const changes = Object.fromEntries(changedFields.map((key) => [key, current[key]]));
      return { ...next, ...changes };
    });
    if (newerEntry.profileId) setProfileId(newerEntry.profileId);
    setSource(newerEntry);
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || newerEntry || unavailableProfile) return;
    const { weeklyTime, ...fields } = draft;
    for (const { key } of textFields) fields[key] = fields[key].trim();
    if (!fields.fullName) {
      setError("Informe o nome completo.");
      return;
    }
    const weeklyMinutes = parseWeeklyTime(weeklyTime.trim());
    if (weeklyTime.trim() && weeklyMinutes === null) {
      setError("Informe a carga semanal entre 00:01 e 168:00.");
      return;
    }

    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const recordId = source?.updatedAt ? source.id : (newId.current ??= window.crypto.randomUUID());
      const result = await onSave({
        ...fields,
        id: recordId,
        profileId: source?.profileId ?? (profileId || null),
        updatedAt: source?.updatedAt ?? null,
        weeklyMinutes,
      });
      if (result.ok) {
        onSaved(result.message);
      } else {
        setError(result.message);
        if (result.refresh) router.refresh();
      }
    } catch {
      setError("Não foi possível salvar o cadastro. Tente novamente.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section className={styles.editor} aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>{entry ? "Editar cadastro" : "Cadastrar colaborador"}</h3>
      <form onSubmit={submit}>
        <fieldset className={styles.editorFields} disabled={busy}>
          {textFields.map(({ key, label }) => (
            <label key={key} className={key === "fullName" ? `${people.field} ${styles.wide}` : people.field}>
              {label}
              <input
                ref={key === "fullName" ? nameInput : undefined}
                className={styles.input}
                type="text"
                name={key}
                required={key === "fullName"}
                maxLength={employeeFieldLimits[key]}
                value={draft[key]}
                onChange={(event) => update(key, event.target.value)}
              />
            </label>
          ))}
          <label className={people.field}>
            Data de admissão
            <input className={styles.input} type="date" name="admissionDate" min="1900-01-01" max="2099-12-31" value={draft.admissionDate} onChange={(event) => update("admissionDate", event.target.value)} />
          </label>
          <label className={people.field}>
            Carga semanal (HH:MM)
            <input className={styles.input} type="text" name="weeklyTime" maxLength={6} placeholder="44:00" value={draft.weeklyTime} onChange={(event) => update("weeklyTime", event.target.value)} />
          </label>
          <label className={people.field}>
            Unidade
            <input className={styles.input} type="text" value={unitName} readOnly />
          </label>
          <label className={people.field}>
            Situação do cadastro
            <select name="active" value={draft.active ? "active" : "inactive"} onChange={(event) => update("active", event.target.value === "active")}>
              <option value="active">Ativo</option>
              <option value="inactive">Inativo</option>
            </select>
          </label>
          {source?.profileId ? (
            <label className={`${people.field} ${styles.wide}`}>
              Perfil do Hub
              <input className={styles.input} type="text" value={getHubProfileLabel(source)} readOnly />
            </label>
          ) : (
            <label className={`${people.field} ${styles.wide}`}>
              Vincular perfil do Hub (opcional)
              <select name="profileId" value={profileId} onChange={(event) => setProfileId(event.target.value)}>
                <option value="">Manter sem vínculo</option>
                {unavailableProfile && <option value={profileId} disabled>Perfil selecionado indisponível</option>}
                {availableProfiles.map((item) => <option key={item.id} value={item.id}>{item.fullName}{item.active ? "" : " · Inativo"}</option>)}
              </select>
            </label>
          )}
        </fieldset>
        {unavailableProfile && <p className={styles.error} role="alert">Selecione um perfil disponível ou mantenha o cadastro sem vínculo.</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}
        {newerEntry && (
          <div className={styles.conflict}>
            <p role="status">O cadastro mudou desde que você abriu a edição.</p>
            <details>
              <summary>Conferir dados atuais</summary>
              <EmployeeFacts entry={newerEntry} unitName={unitName} />
            </details>
            <button type="button" className={styles.secondary} onClick={keepChanges}>Manter minhas alterações</button>
          </div>
        )}
        <div className={styles.editorActions}>
          <button type="submit" className={styles.primary} disabled={busy || Boolean(newerEntry) || unavailableProfile}>{busy ? "Salvando…" : "Salvar cadastro"}</button>
          <button type="button" className={styles.secondary} disabled={busy} onClick={onClose}>Cancelar</button>
        </div>
      </form>
    </section>
  );
}

export function EmployeeDirectory({ entries, availableProfiles, unitName, onSave, error }: Props) {
  const router = useRouter();
  const id = useId();
  const createButton = useRef<HTMLButtonElement>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const [editor, setEditor] = useState<OpenEditor | null>(null);
  const [message, setMessage] = useState("");
  const term = normalize(search);
  const results = entries.filter((entry) =>
    (status === "all" || entry.active === (status === "active")) &&
    [entry.fullName, entry.registrationNumber, entry.jobTitle, entry.department].some((value) => normalize(value).includes(term)),
  ).sort((first, second) => nameOrder.compare(first.fullName, second.fullName));
  const originalEntry = editor?.entry;
  const latestEntry = originalEntry ? entries.find((entry) =>
    entry.id === originalEntry.id || (originalEntry.profileId !== null && entry.profileId === originalEntry.profileId),
  ) : undefined;

  function open(entry: EmployeeEntry | null) {
    setEditor({ entry });
    setMessage("");
  }

  function close() {
    setEditor(null);
    requestAnimationFrame(() => createButton.current?.focus());
  }

  function saved(message: string) {
    close();
    setMessage(message);
    router.refresh();
  }

  return (
    <section className={layout.panel} aria-labelledby={`${id}-title`}>
      <div className={styles.heading}>
        <h2 id={`${id}-title`}>Pessoas da unidade</h2>
        <button ref={createButton} type="button" className={styles.primary} disabled={Boolean(editor) || Boolean(error)} onClick={() => open(null)}>
          <Plus aria-hidden="true" size={17} />
          Novo colaborador
        </button>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {editor && (
        <EmployeeEditor
          entry={editor.entry}
          latestEntry={latestEntry}
          availableProfiles={availableProfiles}
          unitName={unitName}
          onSave={onSave}
          onClose={close}
          onSaved={saved}
        />
      )}
      <div className={styles.feedback} role="status">{message}</div>
      <div className={people.filters}>
        <label className={people.field}>
          Buscar colaborador
          <span className={people.searchControl}>
            <Search aria-hidden="true" size={18} />
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nome, matrícula, cargo ou setor" />
          </span>
        </label>
        <label className={people.field}>
          Filtrar por situação
          <select value={status} onChange={(event) => setStatus(event.target.value as Status)}>
            <option value="all">Todas</option>
            <option value="active">Ativos</option>
            <option value="inactive">Inativos</option>
          </select>
        </label>
      </div>
      {!error && <p className={people.result} role="status">{results.length} {results.length === 1 ? "pessoa encontrada" : "pessoas encontradas"}</p>}
      {results.length > 0 && (
        <ul className={people.people} role="list">
          {results.map((entry) => {
            const isRH = entry.profileRole === "rh";
            const subtitle = isRH ? "RH" : [entry.jobTitle, entry.department].filter(Boolean).join(" · ");
            const canViewOperations = entry.profileId && entry.profileRole === "colaborador" && entry.profileActive;
            const employeeQuery = `?colaborador=${encodeURIComponent(entry.profileId ?? "")}`;
            return (
              <li key={entry.id}>
                <details className={people.person} name={id}>
                  <summary className={people.personSummary}>
                    <span className={people.personName}>
                      <strong>{entry.fullName}</strong>
                      {subtitle && <span>{subtitle}</span>}
                    </span>
                    <span className={people.status} data-active={entry.active}>{entry.active ? "Ativo" : "Inativo"}</span>
                    <ChevronDown className={people.disclosureIcon} aria-hidden="true" size={18} />
                  </summary>
                  <div className={people.personDetails}>
                    <EmployeeFacts entry={entry} unitName={unitName} />
                    {!isRH && (
                      <div className={styles.cardActions}>
                        <button type="button" className={styles.secondary} disabled={Boolean(editor) || Boolean(error)} onClick={() => open(entry)}>
                          <Pencil aria-hidden="true" size={16} />Editar cadastro
                        </button>
                        {canViewOperations && (
                          <>
                            <Link className={styles.secondary} href={`/painel/escalas${employeeQuery}`}><CalendarRange aria-hidden="true" size={16} />Ver escala</Link>
                            <Link className={styles.secondary} href={`/painel/ponto${employeeQuery}`}><Clock3 aria-hidden="true" size={16} />Ver ponto</Link>
                            <Link className={styles.secondary} href={`/painel/banco-de-horas${employeeQuery}`}><Hourglass aria-hidden="true" size={16} />Ver banco de horas</Link>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
      {!error && results.length === 0 && <p className={people.empty}>{entries.length ? "Nenhuma pessoa corresponde aos filtros." : "Ainda não há colaboradores cadastrados nesta unidade."}</p>}
    </section>
  );
}
