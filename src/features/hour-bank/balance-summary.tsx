import { ArrowDownLeft, ArrowUpRight, Clock3, History } from "lucide-react";
import { formatMinutes, type summarizeLedger } from "./ledger";
import styles from "./hour-bank.module.css";

type Balances = Pick<ReturnType<typeof summarizeLedger>, "previous" | "credits" | "debits" | "closing">;

export function BalanceSummary({ balances, closingLabel = "Saldo ao fim do mês" }: {
  balances?: Balances;
  closingLabel?: string;
}) {
  const metrics = [
    { label: "Saldo anterior", amount: balances?.previous, Icon: History },
    { label: "Créditos do mês", amount: balances?.credits, Icon: ArrowUpRight },
    { label: "Débitos do mês", amount: balances?.debits, Icon: ArrowDownLeft },
    { label: closingLabel, amount: balances?.closing, Icon: Clock3, closing: true },
  ];

  return (
    <dl className={styles.summary} aria-label="Resumo do banco de horas" aria-live="polite">
      {metrics.map(({ label, amount, Icon, closing }) => (
        <div key={label} className={closing ? styles.closing : styles.metric}>
          <dt><Icon size={17} aria-hidden="true" /> {label}</dt>
          <dd>{amount === undefined ? <span aria-label="Indisponível">—</span> : formatMinutes(amount)}</dd>
        </div>
      ))}
    </dl>
  );
}
