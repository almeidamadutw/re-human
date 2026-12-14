import Link from "next/link";
import { CalendarDays, Clock3 } from "lucide-react";
import type { StaffMember } from "@/lib/auth/profile";
import { AttendanceFilters } from "./attendance-filters";
import type { ImportedPunch } from "./import-actions";
import { AttendanceImportPanel } from "./import-panel";
import styles from "./attendance-screen.module.css";

type Props = {
  month: string;
  unitId: string;
  punches: ImportedPunch[];
  error?: string;
  staff?: StaffMember[];
  selectedEmployeeId?: string;
};

type AttendanceDay = { employeeId: string; date: string; times: string[] };

const monthFormat = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
const dayFormat = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", weekday: "short", timeZone: "UTC" });

function calendarDate(date: string) {
  return new Date(`${date}T12:00:00Z`);
}

function groupPunches(punches: ImportedPunch[]) {
  const days = new Map<string, AttendanceDay>();

  for (const { employeeId, date, time } of punches) {
    const key = `${date}:${employeeId}`;
    const day = days.get(key) ?? { employeeId, date, times: [] };
    day.times.push(time);
    days.set(key, day);
  }

  return Array.from(days.entries());
}

export function ImportedAttendanceScreen({ month, unitId, punches, error, staff, selectedEmployeeId }: Props) {
  const people = new Map(staff?.map((person) => [person.id, person.fullName]));
  const days = groupPunches(punches);

  return (
    <div className={styles.screen}>
      {staff && <AttendanceImportPanel staff={staff} unitId={unitId} />}
      <section className={styles.panel} aria-labelledby="attendance-filters-title">
        <header className={styles.panelHeading}>
          <h2 id="attendance-filters-title">Espelho de ponto</h2>
          <Link className={styles.request} prefetch={false}
            href={`/painel/${staff ? "fechamento-do-ponto" : "meu-espelho-de-ponto"}?mes=${month}${selectedEmployeeId ? "&colaborador=" + encodeURIComponent(selectedEmployeeId) : ""}`}>
            {staff ? "Abrir fechamento mensal" : "Ver espelho fechado"}
          </Link>
          {!staff && (
            <Link href="/painel/minhas-solicitacoes?tipo=ajuste-ponto" className={styles.request}>
              Solicitar ajuste de ponto
            </Link>
          )}
        </header>
        <AttendanceFilters month={month} staff={staff} selectedEmployeeId={selectedEmployeeId} />
      </section>

      <section className={styles.panel} aria-labelledby="attendance-month-title">
        <header className={styles.panelHeading}>
          <h2 id="attendance-month-title" className={styles.monthTitle}>{monthFormat.format(calendarDate(`${month}-01`))}</h2>
          {!error && (
            <span className={styles.count}>{punches.length} {punches.length === 1 ? "marcação" : "marcações"}</span>
          )}
        </header>
        {error && <p className={styles.empty} role="alert">{error}</p>}
        {!error && days.length === 0 && (
          <div className={styles.integration}>
            <Clock3 size={21} aria-hidden="true" />
            <div>
              <h3>Nenhuma marcação neste período</h3>
              <p>{staff ? "As marcações aparecem aqui após a importação." : "As marcações aparecem aqui depois que o RH importar os dados do aparelho."}</p>
            </div>
          </div>
        )}
        {!error && days.length > 0 && (
          <ul className={styles.list} role="list">
            {days.map(([key, { employeeId, date, times }]) => (
              <li className={styles.row} key={key}>
                <div className={styles.markingDate}>
                  <CalendarDays size={17} aria-hidden="true" />
                  <div>
                    <time dateTime={date}>{dayFormat.format(calendarDate(date))}</time>
                    {staff && <strong>{people.get(employeeId) ?? "Colaborador sem cadastro nesta unidade"}</strong>}
                  </div>
                </div>
                <ul className={styles.importedTimes} role="list" aria-label="Horários registrados">
                  {times.map((time) => (
                    <li key={time}><time dateTime={time}>{time.endsWith(":00") && time.length === 8 ? time.slice(0, 5) : time}</time></li>
                  ))}
                </ul>
                {!staff && (
                  <Link
                    href={`/painel/minhas-solicitacoes?tipo=ajuste-ponto&data=${date}`}
                    className={styles.request}
                    aria-label={`Solicitar ajuste de ponto para ${dayFormat.format(calendarDate(date))}`}
                    prefetch={false}
                  >
                    Solicitar ajuste
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
