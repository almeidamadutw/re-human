"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { CalendarDays, Clock3, Pencil, Plus, Trash2 } from "lucide-react";
import { ShiftCalendar } from "./shift-calendar";
import type { Shift, ShiftActionState, ShiftMember, ShiftValues } from "./types";
import { getMonthRange, readShiftValues } from "./validation";
import styles from "./shift-screen.module.css";

type ShiftAction = (state: ShiftActionState, formData: FormData) => Promise<ShiftActionState>;

type Props = {
  mode: "rh" | "colaborador";
  month: string;
  shifts: Shift[];
  members?: ShiftMember[];
  selectedEmployeeId?: string;
  loadError?: string;
  today?: string;
  preview?: boolean;
  saveAction?: ShiftAction;
  cancelAction?: ShiftAction;
};

type DemoChanges = Record<string, Shift | null>;

const demoKey = "re-human:demo:escalas:v1";
const idle: ShiftActionState = { status: "idle", message: "" };
const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long", day: "2-digit", month: "short", timeZone: "UTC",
});
const monthFormat = new Intl.DateTimeFormat("pt-BR", {
  month: "long", year: "numeric", timeZone: "UTC",
});

function localDate(date: string): Date {
  return new Date(`${date}T12:00:00Z`);
}

function error(message: string): ShiftActionState {
  return { status: "error", message };
}

function loadDemoChanges(): DemoChanges {
  const raw = sessionStorage.getItem(demoKey);
  if (!raw) return {};

  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as DemoChanges : {};
  } catch {
    return {};
  }
}

function withDemoChanges(shifts: Shift[], changes: DemoChanges): Shift[] {
  const byId = new Map(shifts.map((shift) => [shift.id, shift]));

  for (const [id, shift] of Object.entries(changes)) {
    if (shift) byId.set(id, shift);
    else byId.delete(id);
  }

  return [...byId.values()];
}

function timeRange(start: string, end: string): string {
  return `${start.slice(0, 5)} às ${end.slice(0, 5)}`;
}

function MonthFilter({ month, members, selectedEmployeeId, preview }: Pick<Props, "month" | "members" | "selectedEmployeeId" | "preview">) {
  return (
    <form method="get" className={styles.filters} aria-label="Filtros da escala">
      {preview && <input type="hidden" name="perfil" value="rh" />}
      <label className={styles.field}>
        Mês
        <input key={month} type="month" name="mes" defaultValue={month} required />
      </label>
      <label className={styles.field}>
        Colaborador
        <select key={selectedEmployeeId ?? "todos"} name="colaborador" defaultValue={selectedEmployeeId ?? ""}>
          <option value="">Todas as pessoas</option>
          {members?.map((member) => <option key={member.id} value={member.id}>{member.fullName}</option>)}
        </select>
      </label>
      <button type="submit" className={styles.secondary}>Filtrar</button>
    </form>
  );
}

type EditorProps = {
  action: ShiftAction;
  activeMembers: ShiftMember[];
  shift?: Shift;
  memberLabel?: string;
  initialEmployeeId?: string;
  defaultDate: string;
  firstDate: string;
  lastDate: string;
  onClose: () => void;
};

function ShiftEditor({ action, activeMembers, shift, memberLabel, initialEmployeeId, defaultDate, firstDate, lastDate, onClose }: EditorProps) {
  const [state, formAction, pending] = useActionState(action, idle);
  const [draft, setDraft] = useState<ShiftValues>(() => shift ? {
    employeeId: shift.employeeId, date: shift.date,
    startsAt: shift.startsAt.slice(0, 5), endsAt: shift.endsAt.slice(0, 5),
    breakStartsAt: shift.breakStartsAt?.slice(0, 5) ?? null,
    breakEndsAt: shift.breakEndsAt?.slice(0, 5) ?? null,
  } : {
    employeeId: activeMembers.find((member) => member.id === initialEmployeeId)?.id ?? "",
    date: defaultDate, startsAt: "", endsAt: "", breakStartsAt: null, breakEndsAt: null,
  });
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => { title.current?.focus(); }, []);

  function setField(field: keyof ShiftValues, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  return (
    <section className={styles.panel} aria-labelledby="shift-editor-title">
      <h2 id="shift-editor-title" ref={title} tabIndex={-1}>{shift ? "Editar horário" : "Nova escala"}</h2>
      <form action={formAction} className={styles.editor}>
        {shift && (
          <>
            <input type="hidden" name="id" value={shift.id} />
            <input type="hidden" name="updatedAt" value={shift.updatedAt} />
            <input type="hidden" name="employeeId" value={shift.employeeId} />
            <input type="hidden" name="date" value={shift.date} />
          </>
        )}
        <div className={styles.editorGrid}>
          {shift ? (
            <label className={styles.field}>Colaborador<input type="text" value={memberLabel ?? "Colaborador"} disabled /></label>
          ) : (
            <label className={styles.field}>
              Colaborador
              <select name="employeeId" required value={draft.employeeId} onChange={(event) => setField("employeeId", event.target.value)}>
                <option value="">Selecione uma pessoa</option>
                {activeMembers.map((member) => <option key={member.id} value={member.id}>{member.fullName}</option>)}
              </select>
            </label>
          )}
          <label className={styles.field}>
            Data
            <input type="date" name={shift ? undefined : "date"} required min={firstDate} max={lastDate} value={draft.date} onChange={(event) => setField("date", event.target.value)} disabled={Boolean(shift)} />
          </label>
        </div>
        <fieldset className={styles.timeGroup}>
          <legend>Jornada</legend>
          <div className={styles.editorGrid}>
            <label className={styles.field}>Entrada<input type="time" name="startsAt" value={draft.startsAt} onChange={(event) => setField("startsAt", event.target.value)} required /></label>
            <label className={styles.field}>Saída<input type="time" name="endsAt" value={draft.endsAt} onChange={(event) => setField("endsAt", event.target.value)} required /></label>
          </div>
        </fieldset>
        <fieldset className={styles.timeGroup} aria-describedby="break-hint">
          <legend>Intervalo <span>(opcional)</span></legend>
          <p id="break-hint" className={styles.muted}>Para incluir um intervalo, preencha os dois horários.</p>
          <div className={styles.editorGrid}>
            <label className={styles.field}>Início do intervalo<input type="time" name="breakStartsAt" value={draft.breakStartsAt ?? ""} onChange={(event) => setField("breakStartsAt", event.target.value)} required={Boolean(draft.breakEndsAt)} /></label>
            <label className={styles.field}>Fim do intervalo<input type="time" name="breakEndsAt" value={draft.breakEndsAt ?? ""} onChange={(event) => setField("breakEndsAt", event.target.value)} required={Boolean(draft.breakStartsAt)} /></label>
          </div>
        </fieldset>
        {state.status === "error" && <p role="alert" className={styles.error}>{state.message}</p>}
        <div className={styles.actions}>
          <button className={styles.primary} type="submit" disabled={pending}>{pending ? "Salvando…" : "Salvar escala"}</button>
          <button className={styles.secondary} type="button" onClick={onClose} disabled={pending}>Fechar formulário</button>
        </div>
      </form>
    </section>
  );
}

function ShiftRow({ shift, memberLabel, editable, onEdit, onCancel }: {
  shift: Shift;
  memberLabel?: string;
  editable: boolean;
  onEdit: (shift: Shift) => void;
  onCancel: ShiftAction;
}) {
  const [confirming, setConfirming] = useState(false);
  const [state, cancel, pending] = useActionState(onCancel, idle);
  const cancelTrigger = useRef<HTMLButtonElement>(null);
  const confirmPanel = useRef<HTMLDivElement>(null);
  const date = dateFormat.format(localDate(shift.date));

  useEffect(() => { if (confirming) confirmPanel.current?.focus(); }, [confirming]);

  function closeConfirm() {
    setConfirming(false);
    cancelTrigger.current?.focus();
  }

  return (
    <li className={styles.row}>
      <div className={styles.rowMain}>
        <div className={styles.dateLabel}>
          <CalendarDays size={17} aria-hidden="true" />
          <div>
            <time dateTime={shift.date}>{date}</time>
            {memberLabel && <strong>{memberLabel}</strong>}
          </div>
        </div>
        <dl className={styles.hours}>
          <div><dt>Jornada</dt><dd>{timeRange(shift.startsAt, shift.endsAt)}</dd></div>
          <div><dt>Intervalo</dt><dd>{shift.breakStartsAt && shift.breakEndsAt ? timeRange(shift.breakStartsAt, shift.breakEndsAt) : "Sem intervalo informado"}</dd></div>
        </dl>
        {editable && (
          <div className={styles.rowActions}>
            <button className={styles.secondary} type="button" onClick={() => onEdit(shift)} aria-label={`Editar escala de ${memberLabel ?? "colaborador"}, ${date}`}>
              <Pencil size={15} aria-hidden="true" /> Editar
            </button>
            <button className={styles.secondary} type="button" aria-label={`Cancelar escala de ${memberLabel ?? "colaborador"}, ${date}`} aria-expanded={confirming} ref={cancelTrigger} onClick={() => confirming ? closeConfirm() : setConfirming(true)} disabled={pending}>
              <Trash2 size={15} aria-hidden="true" /> Cancelar escala
            </button>
          </div>
        )}
      </div>
      {confirming && (
        <div className={styles.confirm} ref={confirmPanel} tabIndex={-1}>
          <p>Cancelar esta escala de {memberLabel ?? "colaborador"} em {date}?</p>
          {state.status === "error" && <p role="alert" className={styles.error}>{state.message}</p>}
          <form action={cancel} className={styles.actions}>
            <input type="hidden" name="id" value={shift.id} />
            <input type="hidden" name="updatedAt" value={shift.updatedAt} />
            <button className={styles.danger} type="submit" disabled={pending}>{pending ? "Cancelando…" : "Confirmar cancelamento"}</button>
            <button className={styles.secondary} type="button" onClick={closeConfirm} disabled={pending}>Manter escala</button>
          </form>
        </div>
      )}
    </li>
  );
}

export function ShiftScreen({ mode, month, shifts, members = [], selectedEmployeeId, loadError, today, preview = false, saveAction, cancelAction }: Props) {
  const [changes, setChanges] = useState<DemoChanges>({});
  const [editor, setEditor] = useState<Shift | "new" | null>(null);
  const [message, setMessage] = useState("");
  const newTrigger = useRef<HTMLButtonElement>(null);
  const listTitle = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (preview) {
      try { setChanges(loadDemoChanges()); }
      catch { setChanges({}); }
    }
  }, [preview]);

  const { start, end } = getMonthRange(month);
  const lastDate = new Date(localDate(end).getTime() - 86_400_000).toISOString().slice(0, 10);
  const defaultDate = today?.startsWith(`${month}-`) ? today : start;
  const allShifts = preview ? withDemoChanges(shifts, changes) : shifts;
  const list = allShifts.filter((shift) => shift.date >= start && shift.date < end && (
    mode === "rh" ? !selectedEmployeeId || shift.employeeId === selectedEmployeeId : shift.employeeId === selectedEmployeeId
  )).sort((first, second) => first.date.localeCompare(second.date) || first.startsAt.localeCompare(second.startsAt));

  if (mode === "colaborador") {
    return <ShiftCalendar key={month} month={month} today={today} shifts={list} preview={preview} loadError={loadError} />;
  }

  const membersById = new Map(members.map((member) => [member.id, member]));
  const activeMembers = members.filter((member) => member.active);
  const editable = !loadError && (preview || Boolean(saveAction && cancelAction));

  function persistDemo(next: DemoChanges) {
    sessionStorage.setItem(demoKey, JSON.stringify(next));
    setChanges(next);
  }

  function demoSave(formData: FormData): ShiftActionState {
    const parsed = readShiftValues(formData);
    if ("error" in parsed) return error(parsed.error);

    const { values } = parsed;
    const id = formData.get("id");
    const current = loadDemoChanges();
    const currentShifts = withDemoChanges(shifts, current);
    const target = id ? currentShifts.find((shift) => shift.id === id) : undefined;

    if (id && (!target || target.updatedAt !== formData.get("updatedAt"))) {
      return error("Esta escala foi alterada. Abra o formulário novamente.");
    }
    if (target && (target.date !== values.date || target.employeeId !== values.employeeId)) {
      return error("A data e o colaborador são fixos ao editar um horário.");
    }
    if (!membersById.get(values.employeeId)?.active) {
      return error("Selecione um colaborador ativo.");
    }
    if (currentShifts.some((shift) => shift.id !== id && shift.employeeId === values.employeeId && shift.date === values.date)) {
      return error("Já existe uma escala para esse colaborador nesta data.");
    }

    const nextId = target?.id ?? `demo-${crypto.randomUUID()}`;
    persistDemo({ ...current, [nextId]: { ...values, id: nextId, updatedAt: new Date().toISOString() } });
    return { status: "success", message: target ? "Horário atualizado na demonstração." : "Escala criada na demonstração." };
  }

  function demoCancel(formData: FormData): ShiftActionState {
    const current = loadDemoChanges();
    const target = withDemoChanges(shifts, current).find((shift) => shift.id === formData.get("id"));

    if (!target || target.updatedAt !== formData.get("updatedAt")) {
      return error("Esta escala foi alterada. Confira o horário antes de cancelar.");
    }
    if (!membersById.get(target.employeeId)?.active) {
      return error("Somente escalas de colaboradores ativos podem ser canceladas.");
    }

    persistDemo({ ...current, [target.id]: null });
    return { status: "success", message: "Escala cancelada na demonstração." };
  }

  async function save(state: ShiftActionState, formData: FormData): Promise<ShiftActionState> {
    setMessage("");
    let result: ShiftActionState;
    try {
      result = preview ? demoSave(formData) : await saveAction!(state, formData);
    } catch {
      return error("Não foi possível salvar a escala. Tente novamente.");
    }

    if (result.status === "success") {
      setMessage(result.message);
      setEditor(null);
      listTitle.current?.focus();
    }
    return result;
  }

  async function cancel(state: ShiftActionState, formData: FormData): Promise<ShiftActionState> {
    setMessage("");
    let result: ShiftActionState;
    try {
      result = preview ? demoCancel(formData) : await cancelAction!(state, formData);
    } catch {
      return error("Não foi possível cancelar a escala. Tente novamente.");
    }

    if (result.status === "success") {
      setMessage(result.message);
      setEditor(null);
      listTitle.current?.focus();
    }
    return result;
  }

  function showEditor(shift: Shift | "new") {
    setMessage("");
    setEditor(shift);
  }

  function closeEditor() {
    setEditor(null);
    (editor === "new" ? newTrigger.current : listTitle.current)?.focus();
  }

  const editing = editor && editor !== "new" ? editor : undefined;

  return (
    <div className={styles.screen}>
      <MonthFilter month={month} members={members} selectedEmployeeId={selectedEmployeeId} preview={preview} />

      {editable && (
        <div className={styles.toolbar}>
          <button className={styles.primary} type="button" ref={newTrigger} onClick={() => showEditor("new")} disabled={!activeMembers.length}>
            <Plus size={17} aria-hidden="true" /> Nova escala
          </button>
          {activeMembers.length === 0 && <p className={styles.muted}>É necessário ter um colaborador ativo para incluir uma escala.</p>}
        </div>
      )}

      {editor && editable && (
        <ShiftEditor key={editing ? `${editing.id}:${editing.updatedAt}` : "new"} action={save} activeMembers={activeMembers}
          shift={editing} memberLabel={editing && membersById.get(editing.employeeId)?.fullName} initialEmployeeId={selectedEmployeeId}
          defaultDate={defaultDate} firstDate={start} lastDate={lastDate} onClose={closeEditor} />
      )}

      <div className={styles.status} role="status">{message && <p>{message}</p>}</div>

      <section aria-labelledby="shift-list-title" className={styles.panel}>
        <header className={styles.listHeading}>
          <div>
            <h2 id="shift-list-title" ref={listTitle} tabIndex={-1}>{monthFormat.format(localDate(start))}</h2>
            <p className={styles.muted}>{selectedEmployeeId ? "Escala do colaborador" : "Escala da equipe"}</p>
          </div>
          {!loadError && list.length > 0 && <span className={styles.count}>{list.length === 1 ? "1 turno" : `${list.length} turnos`}</span>}
        </header>
        {loadError ? (
          <p className={styles.error} role="alert">{loadError}</p>
        ) : list.length > 0 ? (
          <ul className={styles.list} role="list">
            {list.map((shift) => {
              const member = membersById.get(shift.employeeId);
              return <ShiftRow key={shift.id} shift={shift} memberLabel={member?.fullName ?? "Colaborador"}
                editable={editable && Boolean(member?.active)} onEdit={showEditor} onCancel={cancel} />;
            })}
          </ul>
        ) : (
          <div className={styles.empty}>
            <Clock3 size={20} aria-hidden="true" />
            <p>Nenhum turno programado para este mês.</p>
          </div>
        )}
      </section>
    </div>
  );
}
