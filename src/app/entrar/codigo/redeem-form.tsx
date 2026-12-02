"use client";

import { ArrowRight } from "lucide-react";
import { useActionState } from "react";
import { redeemCode } from "@/lib/auth/redeem-code";
import styles from "../sign-in.module.css";

export function RedeemCodeForm() {
  const [state, submit, pending] = useActionState(redeemCode, { error: "" });

  return (
    <form action={submit} className={styles.form} aria-busy={pending}>
      <div className={styles.field}>
        <label htmlFor="code-email">E-mail</label>
        <input id="code-email" name="email" type="email" autoComplete="username" maxLength={254} required />
      </div>
      <div className={styles.field}>
        <label htmlFor="access-code">Código de acesso</label>
        <input id="access-code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" maxLength={10} required />
      </div>
      <div className={styles.field}>
        <label htmlFor="new-password">Nova senha</label>
        <input id="new-password" name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
      </div>
      <div className={styles.field}>
        <label htmlFor="password-confirmation">Confirme a senha</label>
        <input id="password-confirmation" name="confirmation" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
      </div>
      {state.error && <p className={styles.error} role="alert">{state.error}</p>}
      <button type="submit" disabled={pending}>
        {pending ? "Salvando…" : "Salvar nova senha"}
        <ArrowRight size={18} aria-hidden="true" />
      </button>
    </form>
  );
}
