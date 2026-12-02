import { ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSupabaseConfig } from "@/lib/auth/config";
import { getProfile } from "@/lib/auth/profile";
import { supportHref } from "@/lib/support-href";
import { SignInForm } from "./sign-in-form";
import styles from "./sign-in.module.css";

export const metadata: Metadata = { title: "Entrar" };
export const dynamic = "force-dynamic";

export default async function SignInPage({ searchParams }: {
  searchParams: Promise<{ senha?: string }>;
}) {
  if (await getProfile()) redirect("/painel");
  const signInAvailable = Boolean(getSupabaseConfig());
  const passwordUpdated = (await searchParams).senha === "atualizada";

  return (
    <>
      <h1 id="sign-in-title">Acesse sua conta</h1>
      <p className={styles.intro}>Use o e-mail da sua conta e a sua senha.</p>
      {passwordUpdated && <p className={styles.notice} role="status">Senha atualizada. Entre com a nova senha.</p>}
      {signInAvailable ? (
        <SignInForm />
      ) : (
        <p className={styles.notice} role="status">O acesso às contas está indisponível neste ambiente.</p>
      )}

      <div className={styles.preview}>
        <Link href="/entrar/codigo">Usar código de acesso <ArrowUpRight size={17} aria-hidden="true" /></Link>
        <p><a href={supportHref("alteracao_senha")}>Solicitar recuperação de senha</a></p>
        <p><a href={supportHref("ativacao_acesso")}>Solicitar primeiro acesso</a></p>
      </div>
      <div className={styles.preview}>
        <Link href="/demo">Ver demonstração <ArrowUpRight size={17} aria-hidden="true" /></Link>
        <p>Explore o portal com dados fictícios.</p>
      </div>
    </>
  );
}
