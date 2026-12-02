import type { StaffMember } from "@/lib/auth/profile";
import styles from "./attendance-screen.module.css";

type Props = {
  month: string;
  demoRole?: "rh" | "colaborador";
  staff?: StaffMember[];
  selectedEmployeeId?: string;
};

export function AttendanceFilters({ month, demoRole, staff, selectedEmployeeId }: Props) {
  return (
    <form className={styles.controls} method="get" aria-label="Filtros do espelho de ponto">
      {demoRole && <input type="hidden" name="perfil" value={demoRole} />}
      <label className={styles.field}>
        Mês
        <input name="mes" type="month" key={month} defaultValue={month} min="2000-01" max="2099-12" required />
      </label>
      {staff && (
        <label className={styles.field}>
          Colaborador
          <select name="colaborador" key={selectedEmployeeId ?? ""} defaultValue={selectedEmployeeId ?? ""}>
            <option value="">Todos os colaboradores</option>
            {staff.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}
          </select>
        </label>
      )}
      <button className={styles.filterButton} type="submit">{staff ? "Filtrar" : "Exibir mês"}</button>
    </form>
  );
}
