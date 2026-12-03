"use client";

import { ArrowRight } from "lucide-react";
import { useActionState } from "react";
import { signInAction } from "@/lib/auth/actions";
import styles from "./sign-in.module.css";

export function SignInForm() {
  const [state, submit, pending] = useActionState(signInAction, { error: "" });

  return (
    <form action={submit} className={styles.form} aria-busy={pending}>
      <div className={styles.field}>
        <label htmlFor="email">Usuário ou e-mail</label>
        <input
          id="email"
          name="email"
          type="text"
          inputMode="email"
          autoCapitalize="none"
          autoComplete="username"
          spellCheck={false}
          maxLength={254}
          aria-describedby={state.error ? "sign-in-error" : undefined}
          required
        />
      </div>
      <div className={styles.field}>
        <label htmlFor="password">Senha</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          maxLength={1024}
          aria-describedby={state.error ? "sign-in-error" : undefined}
          required
        />
      </div>
      {state.error && (
        <p id="sign-in-error" className={styles.error} role="alert">{state.error}</p>
      )}
      <button type="submit" disabled={pending}>
        {pending ? "Entrando…" : "Entrar"}
        <ArrowRight size={18} aria-hidden="true" />
      </button>
    </form>
  );
}
