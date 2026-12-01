import Image from "next/image";
import styles from "./brand-mark.module.css";

export function BrandMark({ full = false }: { full?: boolean }) {
  if (full) {
    return (
      <Image
        src="/brand/re-human-logo.webp"
        alt="RE-HUMAN RH"
        width={356}
        height={360}
        className={styles.logo}
        loading="eager"
        unoptimized
      />
    );
  }

  return (
    <Image
      src="/brand/re-human-simbolo.png"
      alt=""
      width={128}
      height={127}
      className={styles.symbol}
      loading="eager"
      unoptimized
    />
  );
}
