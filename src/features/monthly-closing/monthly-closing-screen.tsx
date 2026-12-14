import Link from "next/link";
import { dateLabel, formatMinutes, monthLabel } from "@/features/hour-bank/ledger";
import layout from "@/features/portal/module-page.module.css";
import { formatRequestEvent } from "@/features/requests/types";
import { getMonthRange } from "@/features/shifts/validation";
import type { Role } from "@/lib/auth/database";
import type { MonthlyPointRequest } from "@/lib/auth/monthly-closing-database";
import { MonthlyClosingControls, PrintMonthlyClosing, type ClosingAction } from "./controls";
import { analyzeMonthlyPoint, getMonthlyMirror, type MonthlyClosingPage } from "./model";
import styles from "./monthly-closing.module.css";

type Detail = NonNullable<MonthlyClosingPage["detail"]>;

function duration(minutes: number) {
  return formatMinutes(minutes).replace(/^\+/, "");
}

function time(value: string) {
  return value.endsWith(":00") && value.length === 8 ? value.slice(0, 5) : value;
}

function describeAdjustment(request: MonthlyPointRequest) {
  const before = request.original_punch_time && time(request.original_punch_time);
  const after = request.effective_punch_time && time(request.effective_punch_time);
  if (request.adjustment_operation === "adicionar") return `Incluída ${after}`;
  if (request.adjustment_operation === "remover") return `Removida ${before}`;
  return `${before} substituída por ${after}`;
}

function MonthlyMirror({ detail, preview }: { detail: Detail; preview: boolean }) {
  const { snapshot, analysis, closed } = detail;
  const days = getMonthlyMirror(snapshot, analysis);
  return (
    <article className={`${layout.panel} ${styles.mirror} ${closed ? styles.printable : ""}`} aria-labelledby="monthly-mirror-title">
      <header className={styles.heading}>
        <div>
          <h2 id="monthly-mirror-title">{closed ? "Espelho de ponto fechado" : "Conferência do espelho de ponto"}</h2>
          <p>{snapshot.employeeName} · {snapshot.unitName} · {monthLabel(snapshot.month)}</p>
        </div>
        {closed && !preview && <PrintMonthlyClosing />}
      </header>
      {closed && <p>Fechado por {closed.closed_by_name} em {formatRequestEvent(closed.closed_at)}.</p>}
      {closed?.closing_note && <p><strong>Ressalva do fechamento</strong> {closed.closing_note}</p>}
      <dl className={styles.summary}>
        <div><dt>Jornada prevista apurada</dt><dd>{duration(analysis.total.expected)}</dd></div>
        <div><dt>Jornada trabalhada apurada</dt><dd>{duration(analysis.total.worked)}</dd></div>
        <div><dt>Compensação usada</dt><dd>{duration(analysis.total.compensation)}</dd></div>
        <div><dt>Saldo do mês</dt><dd>{formatMinutes(analysis.total.balance)}</dd></div>
      </dl>
      {analysis.calculation.issues.length > 0 && <p>Os dias sem apuração aparecem com o motivo e ficam fora dos totais.</p>}
      <div className={styles.tableWrap} role="region" aria-label="Registros diários do espelho" tabIndex={0}>
        <table className={styles.table}>
          <thead><tr>
            <th scope="col">Dia</th><th scope="col">Escala</th><th scope="col">Batidas importadas</th>
            <th scope="col">Ajustes aprovados</th><th scope="col">Trabalhado</th><th scope="col">Saldo</th><th scope="col">Conferência</th>
          </tr></thead>
          <tbody>
            {days.map(({ date, shift, punches, adjustments, bank, issue, vacation }) => (
              <tr key={date}>
                <th scope="row"><time dateTime={date}>{dateLabel(date)}</time></th>
                <td>{shift ? <>{time(shift.starts_at)}–{time(shift.ends_at)}{shift.break_starts_at && shift.break_ends_at && (
                  <small>Intervalo {time(shift.break_starts_at)}–{time(shift.break_ends_at)}</small>
                )}</> : "—"}</td>
                <td>{punches.length ? punches.map(time).join(" · ") : "—"}</td>
                <td>{adjustments.length ? adjustments.map((request) => <small key={request.id}>{describeAdjustment(request)}</small>) : "—"}</td>
                <td>{bank ? duration(bank.workedMinutes) : "—"}</td>
                <td>{bank ? formatMinutes(bank.minutes) : "—"}</td>
                <td>
                  {vacation && <small>Férias aprovadas</small>}
                  {issue && <small>{issue}</small>}
                  {!vacation && !issue && (bank ? "Apurado" : "—")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}

function ClosingHistory({ detail }: { detail: Detail }) {
  if (!detail.history.length) return null;
  const { end } = getMonthRange(detail.snapshot.month);
  return (
    <section className={layout.panel} aria-labelledby="monthly-history-title">
      <h2 id="monthly-history-title">Histórico de fechamentos</h2>
      <ul className={styles.list}>
        {detail.history.map((closed) => {
          const historical = analyzeMonthlyPoint(closed.snapshot, end);
          return (
            <li key={closed.id}>
              <details>
                <summary>Fechado por {closed.closed_by_name} em {formatRequestEvent(closed.closed_at)}</summary>
                {closed.reopened_at && <p>Reaberto por {closed.reopened_by_name} em {formatRequestEvent(closed.reopened_at)}.</p>}
                <p><strong>Motivo da reabertura</strong> {closed.reopen_reason}</p>
                {closed.closing_note && <p><strong>Ressalva do fechamento</strong> {closed.closing_note}</p>}
                {historical.calculation.issues.length > 0 && (
                  <ul>{historical.calculation.issues.map(({ date, message }) => (
                    <li key={date}><time dateTime={date}>{dateLabel(date)}</time> · {message}</li>
                  ))}</ul>
                )}
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function MonthlyClosingScreen({ month, role, data, onClose, onReopen, preview = false }: {
  month: string;
  role: Role;
  data: MonthlyClosingPage;
  onClose?: ClosingAction;
  onReopen?: ClosingAction;
  preview?: boolean;
}) {
  const { detail, people } = data;
  const isRh = role === "rh";
  return (
    <>
      <section className={layout.panel} aria-labelledby="monthly-filter-title">
        <h2 id="monthly-filter-title">Período</h2>
        <form className={styles.filters} method="get">
          {preview && <input type="hidden" name="perfil" value={role} />}
          <label>Mês<input type="month" name="mes" key={month} defaultValue={month} min="2000-01" max="2099-12" required /></label>
          {isRh && <label>Colaborador
            <select name="colaborador" key={data.employeeId ?? ""} defaultValue={data.employeeId ?? ""}>
              <option value="">Toda a equipe</option>
              {people.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
            </select>
          </label>}
          <button className={styles.button} type="submit">Consultar mês</button>
        </form>
        {data.error && <p className={styles.errorText} role="alert">{data.error}</p>}
        {!isRh && !detail && !data.error && <p>Seu espelho de ponto aparece aqui depois que o RH fecha o mês.</p>}
      </section>

      {isRh && !data.employeeId && !data.error && (
        <section className={layout.panel} aria-labelledby="monthly-team-title">
          <h2 id="monthly-team-title">Fechamentos da unidade</h2>
          {people.length === 0 ? <p>Nenhum colaborador nesta unidade.</p> : (
            <div className={styles.tableWrap} role="region" aria-label="Situação por colaborador" tabIndex={0}>
              <table className={styles.table}>
                <thead><tr><th scope="col">Colaborador</th><th scope="col">Situação</th><th scope="col">Dias sem apuração</th><th scope="col">Pedidos pendentes</th><th scope="col">Dias de férias</th></tr></thead>
                <tbody>{people.map(({ id, name, status, issues, pending, vacationDays }) => (
                  <tr key={id}>
                    <th scope="row"><Link href={`?mes=${month}&colaborador=${encodeURIComponent(id)}${preview ? `&perfil=${role}` : ""}`} prefetch={false}>{name}</Link></th>
                    <td>{status}</td><td>{issues}</td><td>{pending}</td><td>{vacationDays}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {isRh && data.employeeId && !detail && !data.error && (
        <section className={layout.panel}><p>Nenhum registro disponível para esta pessoa no mês.</p></section>
      )}

      {isRh && detail && !detail.archived && (
        <section className={layout.panel} aria-labelledby="monthly-review-title">
          <h2 id="monthly-review-title">{detail.closed ? "Mês fechado" : "Revisão do fechamento"}</h2>
          {!detail.closed && <>
            {detail.analysis.pending.length > 0 && (
              <>
                <p>Decida os pedidos pendentes antes de fechar o mês.</p>
                <ul className={styles.list}>{detail.analysis.pending.map((request) => (
                  <li key={request.id}>{preview ? dateLabel(request.request_date) : <Link href={`/painel/aprovacoes#solicitacao-${request.id}`}>
                    {request.request_type === "ajuste-ponto" ? "Ajuste de ponto" : "Compensação"} · {dateLabel(request.request_date)}
                  </Link>}</li>
                ))}</ul>
              </>
            )}
            {detail.analysis.unapplied.length > 0 && (
              <>
                <p>Complete a operação de ponto dos ajustes já aprovados.</p>
                <ul className={styles.list}>{detail.analysis.unapplied.map((request) => (
                  <li key={request.id}>{preview ? dateLabel(request.request_date) : <Link href={`/painel/aprovacoes#solicitacao-${request.id}`}>
                    Ajuste de ponto · {dateLabel(request.request_date)}
                  </Link>}</li>
                ))}</ul>
              </>
            )}
            {detail.analysis.calculation.issues.length > 0 && <p>Para fechar com dias sem apuração, registre uma ressalva. Confira os motivos no espelho.</p>}
            {!detail.analysis.hasSources && <p>Não há batidas, escalas, pedidos ou férias para fechar neste mês.</p>}
            {detail.analysis.hasSources && !detail.analysis.pending.length && !detail.analysis.unapplied.length && !detail.analysis.closingAllowed
              && <p>O fechamento fica disponível após o fim do mês.</p>}
          </>}
          {!preview && <MonthlyClosingControls key={detail.closed?.id ?? detail.revision} context={{
            month,
            employeeId: detail.snapshot.employeeId,
            closingId: detail.closed?.id,
            revision: detail.revision,
            canClose: detail.analysis.closingAllowed,
            requiresNote: detail.analysis.calculation.issues.length > 0,
          }} onClose={onClose} onReopen={onReopen} />}
        </section>
      )}
      {detail && !detail.archived && <MonthlyMirror detail={detail} preview={preview} />}
      {isRh && detail && <ClosingHistory detail={detail} />}
    </>
  );
}
