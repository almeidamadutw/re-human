"use client";

import { ArrowUpRight, CalendarDays, Clock3 } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { demoStaff } from "@/features/portal/demo";
import styles from "./attendance-screen.module.css";

type Role = "rh" | "colaborador";
type Status = "completo" | "incompleto" | "em-revisao";
type Marking = {
  employeeId: string;
  day: string;
  entry: string;
  intervalStart?: string;
  intervalEnd?: string;
  withoutInterval?: boolean;
  exit?: string;
  status: Status;
};

const myDemoId = "demo-employee";
const demoEmployees = demoStaff.filter((person) => person.role === "colaborador" && person.active);
const statuses: Record<Status, string> = {
  completo: "Completo",
  incompleto: "Incompleto",
  "em-revisao": "Em revisão",
};

const demoMarkings: Marking[] = [
  { employeeId: myDemoId, day: "02", entry: "08:57", intervalStart: "12:03", intervalEnd: "13:03", exit: "18:00", status: "completo" },
  { employeeId: "demo-employee-2", day: "03", entry: "08:29", intervalStart: "12:35", exit: "17:32", status: "incompleto" },
  { employeeId: myDemoId, day: "05", entry: "07:58", withoutInterval: true, exit: "12:03", status: "completo" },
  { employeeId: myDemoId, day: "08", entry: "09:01", intervalStart: "12:00", intervalEnd: "13:02", status: "incompleto" },
  { employeeId: myDemoId, day: "09", entry: "09:12", intervalStart: "12:00", intervalEnd: "13:00", exit: "18:07", status: "em-revisao" },
  { employeeId: "demo-employee-2", day: "09", entry: "08:30", intervalStart: "12:31", intervalEnd: "13:31", exit: "17:34", status: "completo" },
];

const monthFormat = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
const dayFormat = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", weekday: "short", timeZone: "UTC" });

function calendarDate(date: string) {
  return new Date(`${date}T12:00:00Z`);
}

function MarkingRow({ marking, month, role }: { marking: Marking; month: string; role: Role }) {
  const dateId = useId();
  const date = `${month}-${marking.day}`;
  const employee = role === "rh" ? demoEmployees.find((person) => person.id === marking.employeeId) : null;
  const missingInterval = marking.withoutInterval ? "Não previsto" : "Sem registro";
  const times = [
    { label: "Entrada", time: marking.entry },
    { label: "Saída para intervalo", time: marking.intervalStart, fallback: missingInterval },
    { label: "Retorno do intervalo", time: marking.intervalEnd, fallback: missingInterval },
    { label: "Saída", time: marking.exit },
  ];

  return (
    <li className={styles.row}>
      <header className={styles.rowHeading}>
        <div className={styles.markingDate}>
          <CalendarDays aria-hidden="true" size={17} />
          <div>
            <time dateTime={date} id={dateId}>{dayFormat.format(calendarDate(date))}</time>
            {employee && <strong>{employee.fullName}</strong>}
          </div>
        </div>
        <span className={styles.status} data-status={marking.status}>{statuses[marking.status]}</span>
      </header>
      <dl className={styles.markings}>
        {times.map(({ label, time, fallback }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{time ? <time dateTime={time}>{time}</time> : <span className={styles.missing}>{fallback ?? "Sem registro"}</span>}</dd>
          </div>
        ))}
      </dl>
      {role === "colaborador" && (
        <Link className={styles.request} href={`/demo/minhas-solicitacoes?perfil=colaborador&tipo=ajuste-ponto&data=${date}`} aria-describedby={dateId} prefetch={false}>
          Solicitar correção <ArrowUpRight size={16} aria-hidden="true" />
        </Link>
      )}
    </li>
  );
}

export function AttendanceScreen({ role, month, preview }: { role: Role; month: string; preview: boolean }) {
  const title = useId();
  const monthTitle = useId();
  const [employee, setEmployee] = useState("");
  const [status, setStatus] = useState("");
  const isRh = role === "rh";
  const showFilters = preview && isRh;
  const markings = preview ? demoMarkings.filter((marking) => (
    (isRh ? !employee || marking.employeeId === employee : marking.employeeId === myDemoId) &&
    (!status || marking.status === status)
  )) : [];

  return (
    <div className={styles.screen}>
      <section className={styles.panel} aria-labelledby={title}>
        <header className={styles.panelHeading}>
          <h2 id={title}>Espelho de ponto</h2>
          {preview && <span className={styles.demo} role="note">Marcações simuladas</span>}
        </header>
        <form className={styles.controls} method="get" aria-label="Selecionar mês do espelho de ponto">
          {preview && <input type="hidden" name="perfil" value={role} />}
          <label className={styles.field}>
            Mês
            <input name="mes" type="month" key={month} defaultValue={month} min="2000-01" max="2099-12" required />
          </label>
          <button className={styles.filterButton} type="submit">Exibir mês</button>
        </form>
        {showFilters && (
          <div className={styles.controls}>
            <label className={styles.field}>
              Colaborador
              <select value={employee} onChange={(event) => setEmployee(event.currentTarget.value)}>
                <option value="">Todos os colaboradores</option>
                {demoEmployees.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}
              </select>
            </label>
            <label className={styles.field}>
              Situação
              <select value={status} onChange={(event) => setStatus(event.currentTarget.value)}>
                <option value="">Todas as situações</option>
                {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </div>
        )}
      </section>

      <section className={styles.panel} aria-labelledby={monthTitle}>
        <header className={styles.panelHeading}>
          <h2 id={monthTitle} className={styles.monthTitle}>{monthFormat.format(calendarDate(`${month}-01`))}</h2>
          {preview && <span className={styles.count} role="status">{markings.length} {markings.length === 1 ? "registro" : "registros"}</span>}
        </header>
        {preview && markings.length > 0 && (
          <ul className={styles.list} role="list">
            {markings.map((marking) => <MarkingRow key={`${marking.employeeId}-${marking.day}`} marking={marking} month={month} role={role} />)}
          </ul>
        )}
        {preview && markings.length === 0 && <p className={styles.empty}>Nenhuma marcação encontrada para os filtros selecionados.</p>}
        {!preview && (
          <div className={styles.integration}>
            <Clock3 size={21} aria-hidden="true" />
            <div>
              <h3>Integração de ponto pendente</h3>
              <p>{isRh
                ? "As marcações da equipe aparecerão aqui após a integração com o sistema de ponto."
                : "Suas marcações aparecerão aqui quando a unidade integrar o sistema de ponto."}</p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
