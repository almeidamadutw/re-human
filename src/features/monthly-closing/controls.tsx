"use client";

import { Printer } from "lucide-react";
import { useActionState } from "react";
import styles from "./monthly-closing.module.css";

export type ClosingAction = (form: FormData) => Promise<{ ok: boolean; message: string }>;

export function MonthlyClosingControls({
  context, onClose, onReopen,
}: {
  context: { month: string; employeeId: string; revision?: string; closingId?: string; canClose: boolean; requiresNote: boolean };
  onClose?: ClosingAction;
  onReopen?: ClosingAction;
}) {
  const reopening = Boolean(context.closingId);
  const action = reopening ? onReopen : onClose;
  const [state, submit, pending] = useActionState(async (_state: { ok: boolean; message: string } | null, form: FormData) => {
    return action ? action(form) : null;
  }, null);
  if (!action || (!reopening && (!context.canClose || !context.revision))) return null;

  return (
    <form action={submit} className={styles.action}>
      {reopening ? (
        <>
          <input type="hidden" name="closingId" value={context.closingId} />
          <label>Motivo da reabertura<textarea name="reason" rows={3} maxLength={500} required /></label>
        </>
      ) : (
        <>
          <input type="hidden" name="month" value={context.month} />
          <input type="hidden" name="employeeId" value={context.employeeId} />
          <input type="hidden" name="revision" value={context.revision} />
          <label>Ressalva do fechamento{context.requiresNote ? "" : " (opcional)"}
            <textarea name="closingNote" rows={3} maxLength={500} required={context.requiresNote} />
          </label>
        </>
      )}
      <button className={styles.button} disabled={pending} type="submit">
        {pending ? "Salvando…" : reopening ? "Reabrir mês" : "Fechar mês"}
      </button>
      {state && <p className={state.ok ? undefined : styles.errorText} role={state.ok ? "status" : "alert"}>{state.message}</p>}
    </form>
  );
}

export function PrintMonthlyClosing() {
  return (
    <button className={styles.printButton} type="button" onClick={() => window.print()}>
      <Printer size={17} aria-hidden="true" /> Imprimir ou salvar em PDF
    </button>
  );
}
