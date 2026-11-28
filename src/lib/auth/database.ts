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
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
