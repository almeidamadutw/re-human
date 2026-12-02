"use client";

import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import type { Shift } from "./types";
import { getMonthRange } from "./validation";
import styles from "./shift-calendar.module.css";

type Props = {
  month: string;
  today?: string;
  shifts: Shift[];
  preview?: boolean;
  loadError?: string;
};

const weekdays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const monthFormat = new Intl.DateTimeFormat("pt-BR", {
  month: "long", year: "numeric", timeZone: "UTC",
});
const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long", day: "numeric", month: "long", timeZone: "UTC",
});
const dayKeyOffsets = new Map([
  ["ArrowLeft", -1], ["ArrowRight", 1], ["ArrowUp", -7], ["ArrowDown", 7],
]);

function calendarDate(date: string) {
  return new Date(`${date}T12:00:00Z`);
}

function adjacentMonth(month: string, offset: number) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year, monthNumber - 1 + offset, 1)).toISOString().slice(0, 7);
}

function monthHref(month: string, preview: boolean) {
  return preview ? `/demo/minha-escala?perfil=colaborador&mes=${month}` : `/painel/minha-escala?mes=${month}`;
}

function MonthLink({ month, preview, direction }: { month: string; preview: boolean; direction: -1 | 1 }) {
  const target = adjacentMonth(month, direction);
  const label = direction === -1 ? "Mês anterior" : "Próximo mês";
  const Icon = direction === -1 ? ChevronLeft : ChevronRight;

  if (target < "2000-01" || target > "2099-12") {
    return <button className={styles.monthLink} type="button" aria-label={label} disabled><Icon size={19} aria-hidden="true" /></button>;
  }

  return (
    <Link className={styles.monthLink} href={monthHref(target, preview)} aria-label={label} prefetch={false}>
      <Icon size={19} aria-hidden="true" />
    </Link>
  );
}

function ShiftTimes({ shift }: { shift: Shift }) {
  const { startsAt, endsAt, breakStartsAt, breakEndsAt } = shift;
  const interval = breakStartsAt && breakEndsAt
    ? `${breakStartsAt.slice(0, 5)} às ${breakEndsAt.slice(0, 5)}`
    : "Sem intervalo informado";

  return (
    <dl className={styles.times}>
      <div><dt>Entrada</dt><dd>{startsAt.slice(0, 5)}</dd></div>
      <div><dt>Saída</dt><dd>{endsAt.slice(0, 5)}</dd></div>
      <div className={styles.interval}><dt>Intervalo</dt><dd>{interval}</dd></div>
    </dl>
  );
}

export function ShiftCalendar({ month, today, shifts, preview = false, loadError }: Props) {
  const monthId = useId();
  const keyboardHintId = useId();
  const dayId = useId();
  const grid = useRef<HTMLDivElement>(null);
  const [pickedDay, setPickedDay] = useState<string>();
  const { start, end } = getMonthRange(month);
  const firstDay = calendarDate(start);
  const offset = firstDay.getUTCDay();
  const monthLength = new Date(calendarDate(end).getTime() - 86_400_000).getUTCDate();
  const days = Array.from({ length: monthLength }, (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`);
  const byDate = new Map(shifts.filter((shift) => shift.date >= start && shift.date < end).map((shift) => [shift.date, shift]));
  const todayMonth = today?.slice(0, 7);
  const selectedDay = pickedDay?.startsWith(`${month}-`) ? pickedDay : (
    today && todayMonth === month ? today : days.find((day) => byDate.has(day)) ?? start
  );
  const selectedShift = byDate.get(selectedDay);

  function handleDayKeys(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const distance = dayKeyOffsets.get(event.key);
    if (distance === undefined || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

    event.preventDefault();
    const target = days[index + distance];
    if (target) {
      setPickedDay(target);
      grid.current?.querySelector<HTMLButtonElement>(`[data-date="${target}"]`)?.focus();
    }
  }

  return (
    <section className={styles.panel} aria-labelledby={monthId}>
      <div className={styles.navigation}>
        <MonthLink month={month} preview={preview} direction={-1} />
        <h2 id={monthId}>{monthFormat.format(firstDay)}</h2>
        <MonthLink month={month} preview={preview} direction={1} />
      </div>
      {loadError ? (
        <p className={styles.error} role="alert">{loadError}</p>
      ) : (
        <>
          <p className={styles.keyboardHint} id={keyboardHintId}>Use as setas do teclado para escolher um dia.</p>
          <div className={styles.calendar} role="group" aria-label="Dias do mês" aria-describedby={keyboardHintId} ref={grid}>
            {weekdays.map((day) => <span key={day} className={styles.weekday} aria-hidden="true">{day}</span>)}
            {weekdays.slice(0, offset).map((day) => <span key={`empty-${day}`} aria-hidden="true" />)}
            {days.map((day, index) => {
              const hasShift = byDate.has(day);
              return (
                <button
                  key={day}
                  type="button"
                  className={styles.day}
                  data-date={day}
                  data-shift={hasShift}
                  aria-label={`${dateFormat.format(calendarDate(day))}, ${hasShift ? "com" : "sem"} turno programado`}
                  aria-current={today === day ? "date" : undefined}
                  aria-pressed={selectedDay === day}
                  tabIndex={selectedDay === day ? 0 : -1}
                  onClick={() => setPickedDay(day)}
                  onKeyDown={(event) => handleDayKeys(event, index)}
                >
                  {index + 1}
                </button>
              );
            })}
          </div>
          <div className={styles.legend}>
            {byDate.size > 0 && <span><span className={styles.dot} aria-hidden="true" /> Turno programado</span>}
            {byDate.size === 0 && <span>Nenhum turno programado para este mês.</span>}
            {todayMonth && todayMonth !== month && <Link href={monthHref(todayMonth, preview)} prefetch={false}>Hoje</Link>}
          </div>
          <section className={styles.details} aria-labelledby={dayId} aria-live="polite">
            <h3 id={dayId}>
              <CalendarDays size={17} aria-hidden="true" />
              <time dateTime={selectedDay}>{dateFormat.format(calendarDate(selectedDay))}</time>
            </h3>
            {selectedShift ? <ShiftTimes shift={selectedShift} /> : <p>Nenhum turno programado para este dia.</p>}
          </section>
        </>
      )}
    </section>
  );
}
