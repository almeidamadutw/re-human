export type Role = "rh" | "colaborador";

type ProfileRow = {
  id: string;
  full_name: string;
  role: Role;
  unit_id: string;
  active: boolean;
};

type UnitRow = {
  id: string;
  name: string;
};

type ShiftRow = {
  id: string;
  employee_id: string;
  unit_id: string;
  shift_date: string;
  starts_at: string;
  ends_at: string;
  break_starts_at: string | null;
  break_ends_at: string | null;
  cancelled_at: string | null;
  created_by: string;
  updated_at: string;
};

type ShiftTimes = Pick<ShiftRow, "starts_at" | "ends_at" | "break_starts_at" | "break_ends_at">;

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow;
        Insert: ProfileRow;
        Update: Partial<ProfileRow>;
        Relationships: [
          {
            foreignKeyName: "profiles_unit_id_fkey";
            columns: ["unit_id"];
            isOneToOne: false;
            referencedRelation: "units";
            referencedColumns: ["id"];
          },
        ];
      };
      units: {
        Row: UnitRow;
        Insert: UnitRow;
        Update: Partial<UnitRow>;
        Relationships: [];
      };
      shifts: {
        Row: ShiftRow;
        Insert: ShiftTimes & Pick<ShiftRow, "employee_id" | "unit_id" | "shift_date">;
        Update: Partial<ShiftTimes & Pick<ShiftRow, "cancelled_at">>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
