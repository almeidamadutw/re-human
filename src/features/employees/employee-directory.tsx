"use client";

import Link from "next/link";
import { BriefcaseBusiness, CalendarRange, ChevronDown, Clock3, Hourglass, Pencil, Plus, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import layout from "@/features/portal/module-page.module.css";
import people from "@/features/portal/people.module.css";
import { EmployeePrivateFields, EmployeePrivateProfile } from "./employee-private-fields";
import {
  employeeFieldLimits,
  emptyPrivateDetails,
  type EmployeeActionResult,
  type EmployeeDetailsResult,
  type EmployeeEntry,
  type EmployeeFields,
  type EmployeePrivateDetails,
  type EmployeeProfile,
  type SaveEmployeeInput,
} from "./types";
import styles from "./employee-directory.module.css";

type Props = {
  initialEntryId?: string;
  entries: EmployeeEntry[];
  availableProfiles: EmployeeProfile[];
  unitName: string;
  onSave: (input: SaveEmployeeInput) => Promise<EmployeeActionResult>;
  onLoadDetails: (id: string) => Promise<EmployeeDetailsResult>;
  error?: string;
};

type EmployeeDraft = Omit<EmployeeFields, "weeklyMinutes"> & { weeklyTime: string };
type Status = "all" | "active" | "inactive";
type OpenEditor = { entry: EmployeeEntry | null; initialDetails?: Promise<EmployeeDetailsResult> };
type PrivateDraft = { base: EmployeePrivateDetails; values: EmployeePrivateDetails; updatedAt: string | null };

const textFields = [
  { key: "fullName", label: "Nome completo" },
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
    jobTitle: entry?.jobTitle ?? "",
    department: entry?.department ?? "",
    employmentType: entry?.employmentType ?? "",
    supervisorName: entry?.supervisorName ?? "",
    admissionDate: entry?.admissionDate ?? "",
    weeklyTime: formatWeeklyTime(entry?.weeklyMinutes),
    active: entry?.active ?? true,
  };
}

function rebaseFields<Fields extends object>(current: Fields, previous: Fields, latest: Fields): Fields {
  const merged = { ...latest };
  for (const key of Object.keys(current) as (keyof Fields)[]) {
    if (current[key] !== previous[key]) merged[key] = current[key];
  }
  return merged;
}

async function loadDetails(onLoadDetails: Props["onLoadDetails"], id: string): Promise<EmployeeDetailsResult> {
  try {
    return await onLoadDetails(id);
  } catch {
    return { ok: false, message: "Não foi possível carregar a ficha. Tente novamente." };
  }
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

function EmployeeEditor({ entry, initialDetails, latestEntry, availableProfiles, unitName, onSave, onLoadDetails, onClose, onSaved }: Pick<Props, "availableProfiles" | "unitName" | "onSave" | "onLoadDetails"> & {
  entry: EmployeeEntry | null;
  initialDetails?: Promise<EmployeeDetailsResult>;
  latestEntry?: EmployeeEntry;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const router = useRouter();
  const id = useId();
  const nameInput = useRef<HTMLInputElement>(null);
  const newId = useRef<string | null>(null);
  const submitting = useRef(false);
  const processedLoad = useRef<Promise<EmployeeDetailsResult> | undefined>(undefined);
  const [source, setSource] = useState(entry);
  const [draft, setDraft] = useState(() => getDraft(entry));
  const [detailsRequest, setDetailsRequest] = useState(initialDetails);
  const [privateDraft, setPrivateDraft] = useState<PrivateDraft | null>(() => entry?.updatedAt ? null : {
    base: emptyPrivateDetails, values: emptyPrivateDetails, updatedAt: null,
  });
  const [profileId, setProfileId] = useState(entry?.profileId ?? "");
  const [pending, setPending] = useState<"save" | "rebase" | null>(null);
  const [error, setError] = useState("");
  const [detailsError, setDetailsError] = useState("");
  const busy = pending !== null;
  const newerEntry = latestEntry && source && (
    latestEntry.id !== source.id || latestEntry.updatedAt !== source.updatedAt || latestEntry.profileId !== source.profileId
  ) ? latestEntry : undefined;
  const unavailableProfile = Boolean(profileId && !source?.profileId && !availableProfiles.some((item) => item.id === profileId));
  const detailsOutdated = Boolean(privateDraft && source?.updatedAt && privateDraft.updatedAt !== source.updatedAt);
  const loadingDetails = !privateDraft && !detailsError;

  useEffect(() => nameInput.current?.focus(), []);

  useEffect(() => {
    if (!detailsRequest || processedLoad.current === detailsRequest) return;
    let open = true;
    void detailsRequest.then((result) => {
      if (!open) return;
      processedLoad.current = detailsRequest;
      if (result.ok) {
        setPrivateDraft({ base: result.details, values: result.details, updatedAt: result.updatedAt });
        if (result.updatedAt !== entry?.updatedAt) router.refresh();
      } else {
        setDetailsError(result.message);
      }
    });
    return () => { open = false; };
  }, [detailsRequest, entry?.updatedAt, router]);

  function update<Key extends keyof EmployeeDraft>(key: Key, value: EmployeeDraft[Key]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function updatePrivate(key: keyof EmployeePrivateDetails, value: string) {
    setPrivateDraft((current) => current && { ...current, values: { ...current.values, [key]: value } });
  }

  function retryDetails() {
    if (!entry?.updatedAt) return;
    setDetailsError("");
    setDetailsRequest(loadDetails(onLoadDetails, entry.id));
  }

  async function keepChanges() {
    if (!newerEntry?.updatedAt || loadingDetails || submitting.current) return;
    submitting.current = true;
    setPending("rebase");
    setError("");

    const latestDetails = await loadDetails(onLoadDetails, newerEntry.id);
    submitting.current = false;
    setPending(null);

    if (!latestDetails.ok) {
      setError(latestDetails.message);
      return;
    }
    if (latestDetails.updatedAt !== newerEntry.updatedAt) {
      setError("O cadastro foi atualizado novamente. Confira a versão mais recente.");
      router.refresh();
      return;
    }

    setDraft((current) => rebaseFields(current, getDraft(source), getDraft(newerEntry)));
    setPrivateDraft((current) => {
      const values = current ? rebaseFields(current.values, current.base, latestDetails.details) : latestDetails.details;
      return { base: latestDetails.details, values, updatedAt: latestDetails.updatedAt };
    });
    if (newerEntry.profileId) setProfileId(newerEntry.profileId);
    setSource(newerEntry);
    setDetailsError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || newerEntry || unavailableProfile || !privateDraft || detailsOutdated) return;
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
    setPending("save");
    setError("");
    try {
      const recordId = source?.updatedAt ? source.id : (newId.current ??= window.crypto.randomUUID());
      const result = await onSave({
        ...fields,
        id: recordId,
        profileId: source?.profileId ?? (profileId || null),
        updatedAt: source?.updatedAt ?? null,
        weeklyMinutes,
        details: privateDraft.values,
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
      setPending(null);
    }
  }

  return (
    <section className={styles.editor} aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>{entry ? (entry.updatedAt ? "Editar cadastro" : "Completar cadastro") : "Cadastrar colaborador"}</h3>
      <form method="post" onSubmit={submit} autoComplete="off">
        <fieldset className={`${styles.editorFields} ${styles.editorGroup}`} disabled={busy}>
          <legend>Cadastro na unidade</legend>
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
        {privateDraft && <EmployeePrivateFields values={privateDraft.values} disabled={busy || detailsOutdated} onChange={updatePrivate} />}
        {loadingDetails && <p role="status">Carregando dados da ficha…</p>}
        {detailsError && (
          <div className={styles.detailsError}>
            <p className={styles.error} role="alert">{detailsError}</p>
            <button type="button" className={styles.secondary} disabled={busy} onClick={retryDetails}>Carregar ficha novamente</button>
          </div>
        )}
        {unavailableProfile && <p className={styles.error} role="alert">Selecione um perfil disponível ou mantenha o cadastro sem vínculo.</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}
        {newerEntry && (
          <div className={styles.conflict}>
            <p role="status">O cadastro mudou desde que você abriu a edição.</p>
            <details>
              <summary>Conferir dados atuais</summary>
              <EmployeeFacts entry={newerEntry} unitName={unitName} />
            </details>
            <button type="button" className={styles.secondary} disabled={busy || loadingDetails} onClick={keepChanges}>
              {pending === "rebase" ? "Carregando versão atual…" : "Manter minhas alterações"}
            </button>
          </div>
        )}
        {detailsOutdated && !newerEntry && <p role="status">Atualizando a versão do cadastro…</p>}
        <div className={styles.editorActions}>
          <button type="submit" className={styles.primary} disabled={busy || Boolean(newerEntry) || unavailableProfile || !privateDraft || detailsOutdated}>
            {pending === "save" ? "Salvando…" : "Salvar cadastro"}
          </button>
          <button type="button" className={styles.secondary} disabled={busy} onClick={onClose}>Cancelar</button>
        </div>
      </form>
    </section>
  );
}

export function EmployeeDirectory({ entries, availableProfiles, unitName, initialEntryId, onSave, onLoadDetails, error }: Props) {
  const router = useRouter();
  const id = useId();
  const createButton = useRef<HTMLButtonElement>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const [expandedId, setExpandedId] = useState<string | null>(entries.find(entry => entry.id === initialEntryId)?.id ?? null);
  const [editor, setEditor] = useState<OpenEditor | null>(null);
  const [message, setMessage] = useState("");
  const term = normalize(search);
  const results = entries.filter((entry) =>
    (status === "all" || entry.active === (status === "active")) &&
    [entry.fullName, entry.jobTitle, entry.department].some((value) => normalize(value).includes(term)),
  ).sort((first, second) => nameOrder.compare(first.fullName, second.fullName));
  const originalEntry = editor?.entry;
  const latestEntry = originalEntry ? entries.find((entry) =>
    entry.id === originalEntry.id || (originalEntry.profileId !== null && entry.profileId === originalEntry.profileId),
  ) : undefined;

  function open(entry: EmployeeEntry | null) {
    const initialDetails = entry?.updatedAt ? loadDetails(onLoadDetails, entry.id) : undefined;
    setEditor({ entry, initialDetails });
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
        <Link href="/painel/preparar-equipe" className={styles.secondary} prefetch={false}>Preparar equipe</Link>
        <button ref={createButton} type="button" className={styles.primary} disabled={Boolean(editor) || Boolean(error)} onClick={() => open(null)}>
          <Plus aria-hidden="true" size={17} />
          Novo colaborador
        </button>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {editor && (
        <EmployeeEditor
          entry={editor.entry}
          initialDetails={editor.initialDetails}
          latestEntry={latestEntry}
          availableProfiles={availableProfiles}
          unitName={unitName}
          onSave={onSave}
          onLoadDetails={onLoadDetails}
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
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nome, cargo ou setor" />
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
                <details className={people.person} name={id} open={entry.id === expandedId} onToggle={(event) => {
                  const isOpen = event.currentTarget.open;
                  setExpandedId((current) => isOpen ? entry.id : (current === entry.id ? null : current));
                }}>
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
                          <Pencil aria-hidden="true" size={16} />{entry.updatedAt ? "Editar cadastro" : "Completar cadastro"}
                        </button>
                        {entry.updatedAt && (
                          <Link
                            className={styles.secondary}
                            href={`/painel/colaboradores/${encodeURIComponent(entry.id)}/empresa`}
                            prefetch={false}
                          >
                            <BriefcaseBusiness aria-hidden="true" size={16} />
                            Dados da empresa
                          </Link>
                        )}
                        {entry.updatedAt && entry.active && <Link className={styles.secondary}
                          href={`/painel/checklist-admissao?colaborador=${encodeURIComponent(entry.id)}`} prefetch={false}>Checklist de admissão</Link>}
                        {canViewOperations && (
                          <>
                            <Link className={styles.secondary} href={`/painel/escalas${employeeQuery}`}><CalendarRange aria-hidden="true" size={16} />Ver escala</Link>
                            <Link className={styles.secondary} href={`/painel/ponto${employeeQuery}`}><Clock3 aria-hidden="true" size={16} />Ver ponto</Link>
                            <Link className={styles.secondary} href={`/painel/banco-de-horas${employeeQuery}`}><Hourglass aria-hidden="true" size={16} />Ver banco de horas</Link>
                          </>
                        )}
                      </div>
                    )}
                    {!isRH && !editor && !error && entry.updatedAt && expandedId === entry.id && (
                      <EmployeePrivateProfile key={entry.updatedAt} id={entry.id} onLoadDetails={onLoadDetails} />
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
