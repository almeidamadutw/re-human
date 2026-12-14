type VacationBalanceRow = {
  employee_id: string;
  reference_date: string;
  opening_days: number;
  period_end: string | null;
  note: string | null;
  updated_at: string;
  updated_by: string;
  updated_by_name: string;
};

export type VacationPlanningTables = {
  employee_vacation_balances: {
    Row: VacationBalanceRow;
    Insert: never;
    Update: never;
    Relationships: [{
      foreignKeyName: "employee_vacation_balances_employee_id_fkey";
      columns: ["employee_id"];
      isOneToOne: true;
      referencedRelation: "employee_records";
      referencedColumns: ["id"];
    }];
  };
};

export type VacationPlanningFunctions = {
  save_employee_vacation_balance: {
    Args: {
      record_id: string;
      request_unit_id: string;
      balance_reference_date: string;
      balance_opening_days: number;
      balance_period_end?: string;
      balance_note?: string;
      expected_updated_at?: string;
    };
    Returns: boolean;
  };
};
