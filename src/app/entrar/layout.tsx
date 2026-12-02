import type { ReactNode } from "react";
import { BrandMark } from "@/features/brand/brand-mark";
import styles from "./sign-in.module.css";

export default function EntryLayout({ children }: { children: ReactNode }) {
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
        <div className={styles.panel}>{children}</div>
      </section>
    </main>
  );
}
