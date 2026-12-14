export type ShiftTemplateDay = {
  weekday: number;
  startsAt: string;
  endsAt: string;
  breakStartsAt: string | null;
  breakEndsAt: string | null;
};

export type ShiftTemplateRow = {
  id: string;
  unit_id: string;
  name: string;
  days: ShiftTemplateDay[];
  created_at: string;
  created_by: string;
  updated_at: string;
  updated_by: string;
};

export type RecurringShiftCounts = {
  planned: number;
  excluded: number;
  preserved: number;
  created: number;
};

type ClockCodeRow = {
  unit_id: string;
  clock_code: string;
  employee_id: string;
  updated_at: string;
  updated_by: string;
};

type ConfirmedClockCode = Pick<ClockCodeRow, "clock_code" | "employee_id"> & { expected_updated_at: string | null };

export type ScheduleClockTables = {
  shift_templates: {
    Row: ShiftTemplateRow;
    Insert: never;
    Update: never;
    Relationships: [];
  };
  attendance_clock_codes: {
    Row: ClockCodeRow;
    Insert: never;
    Update: never;
    Relationships: [];
  };
};

export type ScheduleClockFunctions = {
  save_shift_template: {
    Args: {
      request_unit_id: string;
      template_id: string;
      template_name: string;
      template_days: ShiftTemplateDay[];
      expected_updated_at: string | null;
    };
    Returns: ShiftTemplateRow | null;
  };
  process_recurring_shifts: {
    Args: {
      request_unit_id: string;
      template_id: string;
      expected_updated_at: string;
      request_employee_ids: string[];
      starts_on: string;
      ends_on: string;
      excluded_dates: string[];
      commit_shifts: boolean;
    };
    Returns: RecurringShiftCounts;
  };
  confirm_attendance_import_with_clock_codes: {
    Args: {
      request_unit_id: string;
      request_punches: Array<{ employee_id: string; punch_date: string; punch_time: string }>;
      confirmed_clock_codes: ConfirmedClockCode[];
    };
    Returns: number;
  };
};
