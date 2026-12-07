import { BrandMark } from "@/features/brand/brand-mark";
import { hubUrl } from "@/lib/auth/hub-config";
import styles from "../entrar/sign-in.module.css";

export default function HubAccessPage() {
  return (
    <main className={styles.page}>
      <aside className={styles.brand} aria-label="RE-HUMAN"><BrandMark full /></aside>
      <section className={styles.content} aria-labelledby="hub-access-title">
        <div className={styles.panel}>
          <h1 id="hub-access-title">Entrada no RE-HUMAN</h1>
          <p className={styles.intro}>Não foi possível concluir a entrada. Confira seu acesso ao RE-HUMAN no CEO Club Hub.</p>
          <div className={styles.preview}><a href={hubUrl("/espaco/").href}>Voltar ao Hub</a></div>
        </div>
      </section>
    </main>
  );
}
