import type { Metadata } from "next";
import Link from "next/link";
import { supportHref } from "@/lib/support-href";
import { RedeemCodeForm } from "./redeem-form";
import styles from "../sign-in.module.css";

export const metadata: Metadata = { title: "Usar código", robots: { index: false, follow: false } };

export default function RedeemCodePage() {
  return (
    <>
      <h1 id="sign-in-title">Defina sua senha</h1>
      <p className={styles.intro}>Use o e-mail da conta e o código que você recebeu do suporte.</p>
      <RedeemCodeForm />
      <div className={styles.preview}>
        <Link href="/entrar">Voltar para o login</Link>
        <p><a href={supportHref("alteracao_senha")}>Solicitar outro código</a></p>
      </div>
    </>
  );
}
