import { ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandMark } from "@/features/brand/brand-mark";
import { getSupabaseConfig } from "@/lib/auth/config";
import { hubUrl } from "@/lib/auth/hub-config";
import { getProfile } from "@/lib/auth/profile";
import { isHubExclusive } from "@/lib/auth/server";
import { supportHref } from "@/lib/support";
import { SignInForm } from "./sign-in-form";
import styles from "./sign-in.module.css";

export const metadata: Metadata = {
  title: "Entrar",
};
export const dynamic = "force-dynamic";

export default async function SignInPage() {
  if (await getProfile()) {
    redirect("/painel");
  }

  if (await isHubExclusive()) redirect(hubUrl("/espaco/").href);

  const signInAvailable = Boolean(getSupabaseConfig());

  return (
    <main className={styles.page}>
      <aside className={styles.brand} aria-label="RE-HUMAN">
        <BrandMark full />
        <div className={styles.brandIntro}>
          <p>CASAL ODONTO</p>
          <p>Portal de{" "}<br />Recursos Humanos</p>
        </div>
        <p className={styles.locations}>Sorocaba <span>·</span> Salto</p>
      </aside>

      <section className={styles.content} aria-labelledby="sign-in-title">
        <div className={styles.panel}>
          <h1 id="sign-in-title">Acesse sua conta</h1>
          <p className={styles.intro}>Use o e-mail e a senha fornecidos pelo RH.</p>
          {signInAvailable ? (
            <SignInForm />
          ) : (
            <p className={styles.notice} role="status">
              O acesso às contas está indisponível neste ambiente.
            </p>
          )}

          <div className={styles.preview}>
            <a href={supportHref}>Abrir chamado no Hub <ArrowUpRight size={17} aria-hidden="true" /></a>
            <Link href="/demo">
              Ver demonstração <ArrowUpRight size={17} aria-hidden="true" />
            </Link>
            <p>Explore o portal com dados fictícios.</p>
          </div>
        </div>
      </section>
    </main>
  );
}
