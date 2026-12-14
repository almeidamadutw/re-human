"use client";

import { ArrowUpRight, FileSpreadsheet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import type { StaffMember } from "@/lib/auth/profile";
import {
  confirmPunchImport, getRememberedClockCodes, previewPunchImport,
  type ClockCodeConfirmation, type ImportedPunch, type RememberedClockCode,
} from "./import-actions";
import styles from "./import-panel.module.css";

type Workbook = Awaited<ReturnType<typeof import("./import-workbook").parseAttendanceWorkbook>>;
type SourcePerson = Workbook["employees"][number];
type Pending = "reading" | "reviewing" | "confirming";
type Selection = {
  punches: ImportedPunch[];
  mapped: number;
  ignored: number;
  ignoredPunches: number;
  month: string;
};
type Review = Selection & { newCount: number; duplicates: number; confirmations: ClockCodeConfirmation[]; changesToRemember: number };
type Result = { inserted: number; duplicates: number; month: string; remembered: number };

const ignoreOption = "ignorar";
const maxSelectedPunches = 10_000;
const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "UTC" });
const pendingLabels: Record<Pending, string> = {
  reading: "Lendo a planilha…",
  reviewing: "Conferindo as marcações…",
  confirming: "Importando as marcações…",
};

function formatDate(date: string) {
  return dateFormat.format(new Date(`${date}T12:00:00Z`));
}

function formatPeriod(start: string, end: string) {
  return start === end ? formatDate(start) : `${formatDate(start)} a ${formatDate(end)}`;
}

function markingCount(count: number) {
  return `${count} ${count === 1 ? "marcação" : "marcações"}`;
}

function getSelection(people: SourcePerson[], assignments: Map<string, string>, activeIds: Set<string>): Selection | null {
  const punches: ImportedPunch[] = [];
  const used = new Set<string>();
  let ignored = 0;
  let ignoredPunches = 0;
  let earliestDate = "";

  for (const { code, punches: source } of people) {
    const employeeId = assignments.get(code);
    if (employeeId === ignoreOption) {
      ignored++;
      ignoredPunches += source.length;
      continue;
    }

    if (!employeeId || !activeIds.has(employeeId) || used.has(employeeId)) return null;
    used.add(employeeId);

    for (const { date, time } of source) {
      punches.push({ employeeId, date, time });
      if (!earliestDate || date < earliestDate) earliestDate = date;
    }
  }

  return { punches, mapped: used.size, ignored, ignoredPunches, month: earliestDate.slice(0, 7) };
}

function prefillAssignments(mappings: RememberedClockCode[], activeIds: Set<string>) {
  const counts = new Map<string, number>();
  for (const { employeeId } of mappings) counts.set(employeeId, (counts.get(employeeId) ?? 0) + 1);
  return new Map(mappings
    .filter(({ employeeId }) => activeIds.has(employeeId) && counts.get(employeeId) === 1)
    .map(({ code, employeeId }) => [code, employeeId]));
}

function SourceAssignment({ person, staff, value, used, disabled, savedName, wasRemembered, onChange }: {
  person: SourcePerson;
  staff: StaffMember[];
  value?: string;
  used: Set<string>;
  disabled: boolean;
  savedName?: string;
  wasRemembered: boolean;
  onChange: (value: string) => void;
}) {
  const descriptionId = useId();
  const selectId = useId();
  let first = person.punches[0].date;
  let last = first;
  for (const { date } of person.punches) {
    if (date < first) first = date;
    if (date > last) last = date;
  }

  return (
    <li className={styles.mappingRow}>
      <div className={styles.source} id={descriptionId}>
        <span className={styles.code}>Código {person.code}</span>
        <strong>{person.sourceName || "Sem nome na planilha"}</strong>
        <span>{markingCount(person.punches.length)} · {formatPeriod(first, last)}</span>
      </div>
      <div className={styles.field}>
        <label htmlFor={selectId}>Vínculo para o código {person.code}</label>
        <select id={selectId} aria-describedby={descriptionId} disabled={disabled} value={value ?? ""} onChange={(event) => onChange(event.currentTarget.value)}>
          <option value="">Escolher colaborador ou ignorar</option>
          {staff.map((employee) => (
            <option key={employee.id} value={employee.id} disabled={employee.id !== value && used.has(employee.id)}>
              {employee.fullName}
            </option>
          ))}
          <option value={ignoreOption}>Ignorar código e suas marcações</option>
        </select>
        {wasRemembered && (
          <span className={styles.note}>
            {savedName ? `Vínculo salvo: ${savedName}. Confira antes de importar.` : "O colaborador do vínculo salvo está indisponível."}
          </span>
        )}
      </div>
    </li>
  );
}

export function AttendanceImportPanel({ staff, unitId }: { staff: StaffMember[]; unitId: string }) {
  const router = useRouter();
  const titleId = useId();
  const reviewId = useId();
  const mappingTitle = useRef<HTMLHeadingElement>(null);
  const reviewTitle = useRef<HTMLHeadingElement>(null);
  const resultTitle = useRef<HTMLElement>(null);
  const activeStaff = staff.filter((employee) => employee.active && employee.role === "colaborador");
  const [workbook, setWorkbook] = useState<Workbook>();
  const [assignments, setAssignments] = useState(() => new Map<string, string>());
  const [remembered, setRemembered] = useState(() => new Map<string, RememberedClockCode>());
  const [remember, setRemember] = useState(true);
  const [memoryError, setMemoryError] = useState("");
  const [review, setReview] = useState<Review>();
  const [result, setResult] = useState<Result>();
  const [pending, setPending] = useState<Pending>();
  const [error, setError] = useState("");
  const people = workbook?.employees.filter((person) => person.punches.length > 0) ?? [];
  const withoutPunches = workbook ? workbook.employees.length - people.length : 0;
  const assignedIds = new Set(assignments.values());
  const allDecided = people.every(({ code }) => Boolean(assignments.get(code)));
  const hasMapped = activeStaff.some((employee) => assignedIds.has(employee.id));

  useEffect(() => { if (review) reviewTitle.current?.focus(); }, [review]);
  useEffect(() => { if (result) resultTitle.current?.focus(); }, [result]);

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file || pending) return;

    setPending("reading");
    setError("");
    setResult(undefined);
    setReview(undefined);
    setWorkbook(undefined);
    setAssignments(new Map());
    setRemembered(new Map());
    setRemember(true);
    setMemoryError("");

    try {
      const { parseAttendanceWorkbook } = await import("./import-workbook");
      const parsed = await parseAttendanceWorkbook(file);
      const codes = parsed.employees.filter((person) => person.punches.length > 0).map((person) => person.code);
      setWorkbook(parsed);
      try {
        const memory = await getRememberedClockCodes(unitId, codes);
        if (memory.ok) {
          setRemembered(new Map(memory.mappings.map((mapping) => [mapping.code, mapping])));
          setAssignments(prefillAssignments(memory.mappings, new Set(activeStaff.map((employee) => employee.id))));
        } else setMemoryError(memory.error);
      } catch {
        setMemoryError("Não foi possível verificar os vínculos salvos. Selecione os colaboradores para esta importação.");
      }
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "Não foi possível ler a planilha de ponto.");
    } finally {
      input.value = "";
      setPending(undefined);
    }
  }

  function assign(code: string, value: string) {
    setAssignments((current) => new Map(current).set(code, value));
    setError("");
  }

  async function previewImport() {
    if (pending) return;
    const selection = getSelection(people, assignments, new Set(activeStaff.map((employee) => employee.id)));
    if (!selection?.punches.length) {
      setError("Revise os vínculos. Defina cada código e vincule pelo menos um colaborador.");
      return;
    }
    if (selection.punches.length > maxSelectedPunches) {
      setError("Selecione até 10.000 marcações por importação. Para arquivos maiores, exporte o relatório em períodos menores.");
      return;
    }

    setError("");
    setPending("reviewing");
    const confirmations: ClockCodeConfirmation[] = [];
    let changesToRemember = 0;
    if (!memoryError) {
      for (const { code } of people) {
        const employeeId = assignments.get(code);
        const saved = remembered.get(code);
        if (!employeeId || employeeId === ignoreOption) continue;
        const unchanged = employeeId === saved?.employeeId;
        if (!remember && !unchanged) continue;
        // A prefilled link still has to match the database when the import is confirmed.
        confirmations.push({ code, employeeId, expectedUpdatedAt: saved?.updatedAt ?? null });
        if (!unchanged) changesToRemember++;
      }
    }
    try {
      const response = await previewPunchImport(unitId, selection.punches);
      if (response.ok) setReview({ ...selection, newCount: response.newCount, duplicates: response.duplicates, confirmations, changesToRemember });
      else setError(response.error);
    } catch {
      setError("Não foi possível conferir as marcações. Tente novamente.");
    } finally {
      setPending(undefined);
    }
  }

  async function confirmImport() {
    if (pending || !review || (!review.newCount && !review.changesToRemember)) return;

    setError("");
    setPending("confirming");
    try {
      const response = await confirmPunchImport(unitId, review.punches, review.confirmations);
      if (!response.ok) {
        if (response.mappingConflict) {
          setReview(undefined);
          const memory = await getRememberedClockCodes(unitId, people.map((person) => person.code));
          if (memory.ok) setRemembered(new Map(memory.mappings.map((mapping) => [mapping.code, mapping])));
          else setMemoryError(memory.error);
          mappingTitle.current?.focus();
        }
        setError(response.error);
        return;
      }

      setResult({
        inserted: response.inserted ?? response.newCount, duplicates: response.duplicates, month: review.month,
        remembered: review.changesToRemember,
      });
      setReview(undefined);
      setWorkbook(undefined);
      setAssignments(new Map());
      router.refresh();
    } catch {
      setError("Não foi possível concluir a importação. Confira os registros antes de tentar novamente.");
    } finally {
      setPending(undefined);
    }
  }

  function revise() {
    setReview(undefined);
    setError("");
    mappingTitle.current?.focus();
  }

  return (
    <section className={styles.panel} aria-labelledby={titleId}>
      <header className={styles.heading}>
        <span className={styles.icon}><FileSpreadsheet size={21} aria-hidden="true" /></span>
        <div>
          <h2 id={titleId}>Importar planilha de ponto</h2>
          <p>Selecione o XLSX da unidade. A planilha é lida no navegador.</p>
        </div>
      </header>

      <label className={styles.field}>
        Planilha XLSX
        <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={readFile} disabled={Boolean(pending)} />
      </label>

      {workbook && (
        <div className={styles.draft}>
          <div className={styles.workbookSummary}>
            <strong>Período da planilha</strong>
            <span>{formatPeriod(workbook.startDate, workbook.endDate)}</span>
            {withoutPunches > 0 && <span>{withoutPunches} {withoutPunches === 1 ? "código sem marcações" : "códigos sem marcações"}</span>}
          </div>
          {people.length > 0 ? (
            <>
              <h3 ref={mappingTitle} tabIndex={-1}>Vincular colaboradores</h3>
              <p>Escolha uma pessoa ativa da unidade para cada código. Se a pessoa estiver inativa ou fora da lista, selecione a opção de ignorar.</p>
              {!activeStaff.length && <p className={styles.note}>Nenhum colaborador ativo está disponível para vínculo nesta unidade.</p>}
              {memoryError && <p role="alert" className={styles.note}>{memoryError}</p>}
              <ul className={styles.mappingList} role="list">
                {people.map((person) => (
                  <SourceAssignment
                    key={person.code}
                    person={person}
                    staff={activeStaff}
                    value={assignments.get(person.code)}
                    used={assignedIds}
                    disabled={Boolean(review || pending)}
                    wasRemembered={remembered.has(person.code)}
                    savedName={activeStaff.find((employee) => employee.id === remembered.get(person.code)?.employeeId)?.fullName}
                    onChange={(value) => assign(person.code, value)}
                  />
                ))}
              </ul>
              {!review && (
                <>
                  {!memoryError && (
                    <label className={styles.remember}>
                      <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.currentTarget.checked)} disabled={Boolean(pending)} />
                      Lembrar vínculos confirmados nesta unidade
                    </label>
                  )}
                  {allDecided && !hasMapped && <p className={styles.note}>Vincule pelo menos um código para conferir a importação.</p>}
                  <button type="button" className={styles.primary} onClick={previewImport} disabled={Boolean(pending) || !allDecided || !hasMapped}>
                    Conferir importação
                  </button>
                </>
              )}
            </>
          ) : <p>Nenhuma marcação encontrada nesta planilha.</p>}
        </div>
      )}

      {review && (
        <section className={styles.review} aria-labelledby={reviewId}>
          <h3 id={reviewId} ref={reviewTitle} tabIndex={-1}>Revisar importação</h3>
          <dl className={styles.totals}>
            <div><dt>Códigos vinculados</dt><dd>{review.mapped}</dd></div>
            <div><dt>Marcações selecionadas</dt><dd>{review.punches.length}</dd></div>
            <div><dt>Códigos ignorados</dt><dd>{review.ignored}</dd></div>
            <div><dt>Marcações ignoradas</dt><dd>{review.ignoredPunches}</dd></div>
            <div><dt>Repetições na planilha</dt><dd>{workbook?.duplicateCount ?? 0}</dd></div>
            <div><dt>Já registradas</dt><dd>{review.duplicates}</dd></div>
            <div><dt>Novas marcações</dt><dd>{review.newCount}</dd></div>
            {review.changesToRemember > 0 && <div><dt>Vínculos para salvar</dt><dd>{review.changesToRemember}</dd></div>}
          </dl>
          {review.newCount === 0 && <p>Nenhuma marcação nova para importar.</p>}
          <div className={styles.actions}>
            <button type="button" className={styles.primary} onClick={confirmImport} disabled={Boolean(pending) || (!review.newCount && !review.changesToRemember)}>
              {review.newCount ? "Confirmar importação" : "Confirmar vínculos"}
            </button>
            <button type="button" className={styles.secondary} onClick={revise} disabled={Boolean(pending)}>Rever vínculos</button>
          </div>
        </section>
      )}

      <div aria-live="polite" role="status">
        {pending && <p className={styles.note}>{pendingLabels[pending]}</p>}
        {result && (
          <div className={styles.result}>
            <strong ref={resultTitle} tabIndex={-1}>{result.inserted > 0
              ? `${markingCount(result.inserted)} ${result.inserted === 1 ? "importada" : "importadas"}.`
              : "Nenhuma marcação nova foi importada."}</strong>
            <span>{markingCount(result.duplicates)} {result.duplicates === 1 ? "já existente" : "já existentes"}.</span>
            {result.remembered > 0 && <span>{result.remembered} {result.remembered === 1 ? "vínculo salvo" : "vínculos salvos"} nesta unidade.</span>}
            <Link href={`/painel/ponto?mes=${result.month}`} prefetch={false}>
              Ver mês no espelho de ponto <ArrowUpRight aria-hidden="true" size={16} />
            </Link>
          </div>
        )}
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
    </section>
  );
}
