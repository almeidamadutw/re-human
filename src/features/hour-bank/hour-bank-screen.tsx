import Link from "next/link";
import { ArrowRight, ClipboardList } from "lucide-react";
import { BalanceSummary } from "./balance-summary";
import { DemoHourBank } from "./demo-hour-bank";
import { getDemoLedger } from "./demo-ledger";
import { monthLabel } from "./ledger";
import styles from "./hour-bank.module.css";

type Props = { role: "rh" | "colaborador"; month: string; preview: boolean };

export function HourBankScreen({ role, month, preview }: Props) {
  if (preview) {
    const ledger = getDemoLedger(month, role);
    return (
      <div className={styles.screen}>
        <p className={styles.demoNote}>Saldo e lançamentos fictícios para demonstração.</p>
        <DemoHourBank key={`${month}-${role}`} role={role} month={month} {...ledger} />
      </div>
    );
  }

  return (
    <div className={styles.screen}>
      <p className={styles.period}>{monthLabel(month)}</p>
      <BalanceSummary />
      <section className={styles.panel} aria-labelledby="hour-bank-ledger">
        <div className={styles.heading}>
          <h2 id="hour-bank-ledger">Extrato do mês</h2>
        </div>
        <div className={styles.empty}>
          <ClipboardList size={24} aria-hidden="true" />
          <div>
            <strong>Banco de horas em preparação</strong>
            <p>Os saldos e os lançamentos serão exibidos aqui após a configuração do banco de horas.</p>
          </div>
        </div>
      </section>
      {role === "colaborador" && (
        <Link href="/painel/minhas-solicitacoes?tipo=compensacao" className={styles.action}>
          Solicitar compensação <ArrowRight size={17} aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
