import { monthLabel } from "@/features/hour-bank/ledger";
import layout from "@/features/portal/module-page.module.css";
import { ReportExport } from "./report-export";
import { reportCells, reportHeaders, type ReportPage } from "./report";
import styles from "./report-screen.module.css";

export function ReportScreen({ month, unitId, data, preview = false }: { month: string; unitId?: string; data: ReportPage; preview?: boolean }) {
  const { employees, selectedEmployeeId, report, error } = data;
  const rows = report?.rows.map((row) => ({ id: row.id, cells: reportCells(row) })) ?? [];
  const totals = report && reportCells(report.totals);

  return (
    <>
      <section className={layout.panel} aria-labelledby="report-filters">
        <h2 id="report-filters">Filtros do relatório</h2>
        <form className={styles.filters} method="get">
          {preview && <input type="hidden" name="perfil" value="rh" />}
          <label>
            Mês
            <input type="month" name="mes" key={month} defaultValue={month} min="2000-01" max="2099-12" required />
          </label>
          <label>
            Colaborador
            <select name="colaborador" key={selectedEmployeeId ?? ""} defaultValue={selectedEmployeeId ?? ""}>
              <option value="">Toda a equipe</option>
              {employees.map(({ id, fullName, active }) => (
                <option key={id} value={id}>{fullName}{active ? "" : " (inativo)"}</option>
              ))}
            </select>
          </label>
          <button className={styles.apply} type="submit">Exibir relatório</button>
        </form>
        {error && <p className={styles.error} role="alert">{error}</p>}
      </section>

      {report && totals && (
        <section className={layout.panel} aria-labelledby="report-title">
          <div className={styles.heading}>
            <div>
              <h2 id="report-title">Resumo por colaborador</h2>
              <p>{monthLabel(month)}</p>
            </div>
            {!preview && rows.length > 0 && <ReportExport month={month} unitId={unitId} rows={[reportHeaders, ...rows.map(({ cells }) => cells), totals]} />}
          </div>
          {rows.length === 0 ? <p>Nenhum colaborador encontrado nesta unidade.</p> : (
            <>
              <dl className={styles.summary}>
                <div><dt>Fichas ativas</dt><dd>{report.activeEmployees}</dd></div>
                <div><dt>Marcações importadas</dt><dd>{report.totals.punches}</dd></div>
                <div><dt>Dias de férias aprovadas</dt><dd>{report.totals.vacationDays}</dd></div>
                <div><dt>Ocorrências pendentes</dt><dd>{report.totals.pendingOccurrences}</dd></div>
              </dl>
              <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Tabela do relatório mensal">
                <table className={styles.table} aria-labelledby="report-title">
                  <thead><tr>{reportHeaders.map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
                  <tbody>
                    {rows.map(({ id, cells: [name, ...figures] }) => (
                      <tr key={id}>
                        <th scope="row">{name}</th>
                        {figures.map((value, index) => <td key={reportHeaders[index + 1]}>{value}</td>)}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th scope="row">{totals[0]}</th>
                      {totals.slice(1).map((value, index) => <td key={reportHeaders[index + 1]}>{value}</td>)}
                    </tr>
                  </tfoot>
                </table>
              </div>
              <p className={styles.note}>O saldo inclui o histórico apurado. Os débitos incluem a compensação usada. O dia atual entra na apuração no dia seguinte.</p>
            </>
          )}
        </section>
      )}
    </>
  );
}
