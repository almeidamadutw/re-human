"use client";

import { MapPin } from "lucide-react";
import { useId } from "react";
import { useFormStatus } from "react-dom";
import type { UnitOption } from "@/lib/auth/profile";
import { selectRhUnit } from "@/lib/auth/unit-actions";
import type { ModuleSlug } from "./modules";
import styles from "./unit-selector.module.css";

function SwitchButton() {
  const { pending } = useFormStatus();

  return (
    <button className={styles.button} type="submit" disabled={pending}>
      {pending ? "Trocando…" : "Trocar unidade"}
    </button>
  );
}

export function UnitSelector({ activeUnitId, units, module }: {
  activeUnitId: string;
  units: UnitOption[];
  module?: ModuleSlug;
}) {
  const id = useId();

  return (
    <form className={styles.form} action={selectRhUnit} key={activeUnitId}>
      {module && <input type="hidden" name="module" value={module} />}
      <label className={styles.label} htmlFor={id}>
        <MapPin aria-hidden="true" size={15} /> Unidade
      </label>
      <div className={styles.controls}>
        <select className={styles.select} id={id} name="unitId" defaultValue={activeUnitId}>
          {units.map(({ id: unitId, name }) => <option key={unitId} value={unitId}>{name}</option>)}
        </select>
        <SwitchButton />
      </div>
    </form>
  );
}
