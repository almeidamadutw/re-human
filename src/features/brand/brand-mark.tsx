import styles from "./brand-mark.module.css";

export function BrandMark() {
  return <span className={styles.mark} aria-hidden="true"><span /><span /><span /></span>;
}
