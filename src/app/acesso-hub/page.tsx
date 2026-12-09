import { BrandMark } from "@/features/brand/brand-mark";
import { HubFrameStatus, HubLink } from "@/features/dashboard/hub-links";
import { hubUrl } from "@/lib/auth/hub-config";
import styles from "../entrar/sign-in.module.css";

export default async function HubAccessPage({ searchParams }: {
  searchParams: Promise<{ voltar?: string; embed?: string }>;
}) {
  const { voltar, embed } = await searchParams;
  const hub = hubUrl("/espaco/");
  const signedOut = voltar === "1";

  return (
    <main className={styles.page}>
      {(signedOut || embed === "1") && <HubFrameStatus origin={hub.origin} action={signedOut ? "workspace" : "unavailable"} />}
      <aside className={styles.brand} aria-label="RE-HUMAN"><BrandMark full /></aside>
      <section className={styles.content} aria-labelledby="hub-access-title">
        <div className={styles.panel}>
          <h1 id="hub-access-title">Entrada no RE-HUMAN</h1>
          <p className={styles.intro}>{signedOut ? "Você saiu do RE-HUMAN." : "Não foi possível concluir a entrada. Confira seu acesso ao RE-HUMAN no CEO Club Hub."}</p>
          <div className={styles.preview}><HubLink href={hub.href}>Voltar ao Hub</HubLink></div>
        </div>
      </section>
    </main>
  );
}
