"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { getMonthRange } from "./validation";
import type { ShiftMember } from "./types";
import type { RecurringBatch, RecurringCounts, RecurringDay, ShiftTemplate, TemplateDraft } from "./recurring-types";
import base from "./shift-screen.module.css";
import styles from "./recurring-shifts.module.css";

type SaveTemplate = (draft: TemplateDraft) => Promise<{ ok: true; template: ShiftTemplate } | { ok: false; error: string }>;
type BatchAction = (batch: RecurringBatch, commit: boolean) => Promise<{ ok: true; counts: RecurringCounts } | { ok: false; error: string }>;
const week = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
const presetNames = { "08:00": "5x2 · 08h às 18h", "08:30": "5x2 · 08h30 às 18h", manual: "" } as const;
type Preset = keyof typeof presetNames;
const times = [
  ["startsAt", "Entrada"], ["breakStartsAt", "Início do intervalo"], ["breakEndsAt", "Fim do intervalo"], ["endsAt", "Saída"],
] as const;

function TemplateEditor({ initial, preset, save, saved, cancel }: {
  initial?: ShiftTemplate; preset: Preset; save: SaveTemplate; saved: (template: ShiftTemplate) => void; cancel: () => void;
}) {
  const [selected, setSelected] = useState<number[]>(initial ? initial.days.map(d => d.weekday) : [1, 2, 3, 4, 5]);
  const [suggestion, setSuggestion] = useState<Preset>(preset);
  const [name, setName] = useState(initial?.name ?? presetNames[preset]);
  const [exceptionDay, setExceptionDay] = useState(5);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const draftId = useRef(initial?.id);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get("name") ?? "").trim();
    if (!name || selected.length !== 5) {
      setError("Dê um nome ao modelo e marque cinco dias da semana."); return;
    }
    const days: RecurringDay[] = [];
    for (const weekday of [...selected].sort((a, b) => a - b)) {
      const value = (key: string) => String(fields.get(key + weekday) ?? "");
      const startsAt = value("startsAt"), endsAt = value("endsAt");
      const breakStartsAt = value("breakStartsAt") || null, breakEndsAt = value("breakEndsAt") || null;
      if (!startsAt || !endsAt || startsAt >= endsAt || Boolean(breakStartsAt) !== Boolean(breakEndsAt) ||
        (breakStartsAt && breakEndsAt && (breakStartsAt <= startsAt || breakEndsAt >= endsAt || breakStartsAt >= breakEndsAt))) {
        setError(`Confira a entrada, a saída e o intervalo de ${week[weekday - 1].toLowerCase()}.`); return;
      }
      days.push({ weekday, startsAt, endsAt, breakStartsAt, breakEndsAt });
    }
    draftId.current ??= crypto.randomUUID();
    setBusy(true); setError("");
    try {
      const result = await save({ id: draftId.current, updatedAt: initial?.updatedAt ?? null, name, days });
      if (result.ok) saved(result.template);
      else setError(result.error);
    } catch { setError("Não foi possível salvar o modelo. Tente novamente."); }
    finally { setBusy(false); }
  }

  return <form method="post" onSubmit={submit}>
    <fieldset className={styles.fields} disabled={busy}>
      <legend>{initial ? "Editar modelo 5x2" : "Novo modelo 5x2"}</legend>
      <label className={base.field}>Nome do modelo<input name="name" autoFocus value={name} onChange={e => setName(e.target.value)} maxLength={100} required /></label>
      {!initial && <div className={styles.range}>
        <label className={base.field}>Preencher horários a partir de
          <select value={suggestion} onChange={e => {
            const next = e.target.value as Preset;
            if (name === presetNames[suggestion]) setName(presetNames[next]);
            setSuggestion(next);
          }}>
            <option value="08:00">08h às 18h · intervalo de 1h30, um dia com 2h</option>
            <option value="08:30">08h30 às 18h · um dia às 09h, intervalo de 1h</option>
            <option value="manual">Preenchimento manual</option>
          </select>
        </label>
        {suggestion !== "manual" && <label className={base.field}>Dia com horário diferente
          <select value={exceptionDay} onChange={e => setExceptionDay(Number(e.target.value))}>
            {week.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
          </select>
        </label>}
      </div>}
      <p className={base.muted}>Selecione os cinco dias trabalhados. O intervalo é opcional.</p>
      {week.map((label, i) => {
        const weekday = i + 1, enabled = selected.includes(weekday);
        const existing = initial?.days.find(day => day.weekday === weekday);
        const laterStart = suggestion === "08:30";
        const defaults = existing ?? (suggestion === "manual" ? { startsAt: "", endsAt: "", breakStartsAt: "", breakEndsAt: "" } : {
          startsAt: laterStart && weekday === exceptionDay ? "09:00" : suggestion,
          endsAt: "18:00", breakStartsAt: "12:00", breakEndsAt: laterStart ? "13:00" : weekday === exceptionDay ? "14:00" : "13:30",
        });
        return <div key={label} className={styles.day}>
          <label className={styles.check}><input type="checkbox" checked={enabled} onChange={event =>
            setSelected(event.target.checked ? [...selected, weekday] : selected.filter(day => day !== weekday))} />{label}</label>
          <div hidden={!enabled}><div className={styles.times} key={suggestion + exceptionDay}>
            {times.map(([key, title]) => <label className={base.field} key={key}>{title}
              <input aria-label={`${label} · ${title}`} type="time" name={key + weekday} defaultValue={defaults[key]?.slice(0, 5) ?? ""}
                disabled={!enabled} required={enabled && (key === "startsAt" || key === "endsAt")} />
            </label>)}
          </div></div>
        </div>;
      })}
      {error && <p role="alert" className={base.error}>{error}</p>}
      <div className={base.actions}><button className={base.primary}>Salvar modelo</button><button className={base.secondary} type="button" onClick={cancel}>Voltar</button></div>
    </fieldset>
  </form>;
}

function TemplateApplication({ template, members, month, selectedEmployeeId, process, applied }: {
  template: ShiftTemplate; members: ShiftMember[]; month: string; selectedEmployeeId?: string; process: BatchAction; applied: () => void;
}) {
  const { start, end } = getMonthRange(month);
  const last = new Date(Date.parse(end) - 86400000).toISOString().slice(0, 10);
  const [dates, setDates] = useState<string[]>([]);
  const [additionalDate, setAdditionalDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState<{ batch: RecurringBatch; counts: RecurringCounts } | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const startsOn = String(fields.get("start")), endsOn = String(fields.get("end"));
    const employeeIds = fields.getAll("person").map(String);
    setError(""); setMessage("");
    if (!employeeIds.length) { setError("Selecione pelo menos um colaborador."); return; }
    if (additionalDate) { setError("Inclua a data na lista de exceções ou limpe o campo."); return; }
    if (endsOn < startsOn || dates.some(date => date < startsOn || date > endsOn)) {
      setError("Confira o período e mantenha as exceções entre a data inicial e a final."); return;
    }
    const batch = review?.batch ?? { templateId: template.id, updatedAt: template.updatedAt, employeeIds, startsOn, endsOn, excludedDates: dates };
    setBusy(true);
    try {
      const result = await process(batch, Boolean(review));
      if (!result.ok) { setReview(null); setError(result.error); return; }
      if (review) {
        setReview(null); setMessage(`Escala aplicada. Turnos criados: ${result.counts.created}. Já existentes ou cancelados: ${result.counts.preserved}.`); applied();
      } else setReview({ batch, counts: result.counts });
    } catch { setError("Não foi possível confirmar o resultado. Confira o período e tente novamente."); setReview(null); }
    finally { setBusy(false); }
  }

  return <form method="post" onSubmit={submit} onChange={() => { setReview(null); setMessage(""); setError(""); }}>
    <fieldset disabled={busy} className={styles.fields}>
      <legend>Aplicar modelo</legend>
      <div className={styles.range}>
        <label className={base.field}>Data inicial<input type="date" name="start" defaultValue={start} required /></label>
        <label className={base.field}>Data final<input type="date" name="end" defaultValue={last} required /></label>
      </div>
      <fieldset className={base.timeGroup}><legend>Colaboradores</legend>
        {members.map(m => <label key={m.id} className={styles.check}><input type="checkbox" name="person" value={m.id} defaultChecked={m.id === selectedEmployeeId} />{m.fullName}</label>)}
      </fieldset>
      <div className={base.actions}><label className={base.field}>Data a pular<input type="date" value={additionalDate} onChange={event => setAdditionalDate(event.target.value)} /></label>
        <button className={base.secondary} type="button" disabled={!additionalDate} onClick={() => {
          setDates([...new Set([...dates, additionalDate])].sort()); setAdditionalDate(""); setReview(null); setError(""); setMessage("");
        }}>Incluir exceção</button></div>
      {dates.length > 0 && <ul className={styles.exclusions}>{dates.map(date => <li key={date}>
        {date.split("-").reverse().join("/")} <button type="button" className={base.secondary} aria-label={`Remover exceção de ${date}`}
          onClick={() => { setDates(dates.filter(item => item !== date)); setReview(null); setError(""); setMessage(""); }}>Remover</button>
      </li>)}</ul>}
      {review && <p role="status">Turnos a criar: <strong>{review.counts.created}</strong>. Preservados: {review.counts.preserved}. Pulados por exceção: {review.counts.excluded}.</p>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert" className={base.error}>{error}</p>}
      <div className={base.actions}>
        <button className={base.primary} disabled={busy || review?.counts.created === 0}>{busy ? "Aguarde…" : review ? "Confirmar aplicação" : "Conferir escala"}</button>
      </div>
    </fieldset>
  </form>;
}

export function RecurringShifts({ templates, templateError, members, month, selectedEmployeeId, save, process }: {
  templates: ShiftTemplate[]; templateError?: string; members: ShiftMember[]; month: string; selectedEmployeeId?: string; save: SaveTemplate; process: BatchAction;
}) {
  const router = useRouter();
  const [interactive, setInteractive] = useState(false);
  const [editor, setEditor] = useState<"new" | "edit" | null>(null);
  const [preset, setPreset] = useState<Preset>("08:00");
  const [selectedId, setSelectedId] = useState("");
  const [savedName, setSavedName] = useState("");
  const [lastSaved, setLastSaved] = useState<ShiftTemplate>();
  const persisted = templates.find(t => t.id === lastSaved?.id);
  const options = lastSaved && (!persisted || Date.parse(persisted.updatedAt) < Date.parse(lastSaved.updatedAt))
    ? [...templates.filter(t => t.id !== lastSaved.id), lastSaved].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
    : templates;
  const selected = options.find(t => t.id === selectedId) ?? options[0];
  const active = members.filter(m => m.active);
  useEffect(() => setInteractive(true), []);
  return <section className={`${base.panel} ${styles.section}`} aria-labelledby="recurring-title">
    <h2 id="recurring-title">Escalas recorrentes</h2>
    {templateError ? <p className={base.error} role="alert">{templateError}</p> : <>
      <div className={base.actions}>
        {options.length > 0 && <label className={base.field}>Modelo 5x2<select disabled={Boolean(editor)} value={selected?.id ?? ""} onChange={e => { setSelectedId(e.target.value); setSavedName(""); }}>
          {options.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
        {!editor && <><button className={base.secondary} disabled={!interactive} onClick={() => { setEditor("new"); setPreset("08:00"); setSavedName(""); }}>Novo modelo</button>
          {selected && <button className={base.secondary} disabled={!interactive} onClick={() => { setEditor("edit"); setSavedName(""); }}>Editar modelo</button>}</>}
      </div>
      {editor ? <TemplateEditor key={editor + selected?.id} preset={preset} initial={editor === "edit" ? selected : undefined} save={save}
        saved={t => { setLastSaved(t); setSelectedId(t.id); setEditor(null); setSavedName(t.name); router.refresh(); }} cancel={() => setEditor(null)} /> : <>
        {savedName && <p role="status">Modelo salvo: {savedName}.</p>}
        {selected && <>
          <ul className={styles.summary}>{selected.days.map(day => <li key={day.weekday}>
            <strong>{week[day.weekday - 1]}</strong> {day.startsAt.slice(0, 5)}–{day.endsAt.slice(0, 5)}
            {day.breakStartsAt && day.breakEndsAt && <> · intervalo {day.breakStartsAt.slice(0, 5)}–{day.breakEndsAt.slice(0, 5)}</>}
          </li>)}</ul>
          {active.length > 0 && interactive ? <TemplateApplication key={selected.id + selected.updatedAt + month + (selectedEmployeeId ?? "")}
            template={selected} members={active} month={month} selectedEmployeeId={selectedEmployeeId} process={process} applied={() => router.refresh()} /> :
            active.length === 0 && <p className={base.muted}>Vincule um colaborador ativo para aplicar este modelo.</p>}
        </>}
        {!selected && <div className={base.actions}>{(["08:00", "08:30"] as const).map(value => (
          <button key={value} type="button" className={base.secondary} disabled={!interactive} onClick={() => {
            setPreset(value); setEditor("new"); setSavedName("");
          }}>Preparar {presetNames[value]}</button>
        ))}</div>}
      </>}
    </>}
  </section>;
}
