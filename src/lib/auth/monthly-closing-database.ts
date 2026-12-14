import type { EmployeeRequestStatus, EmployeeRequestType, PointAdjustmentOperation } from "./database";

export type MonthlyPointRequest = {
  id: string;
  request_date: string;
  request_type: EmployeeRequestType;
  status: EmployeeRequestStatus;
  decided_at: string | null;
  requested_minutes: number | null;
  requested_time: string | null;
  adjustment_operation: PointAdjustmentOperation | null;
  original_punch_time: string | null;
  effective_punch_time: string | null;
  adjustment_recorded_at: string | null;
};

export type MonthlyPointSnapshot = {
  version: 1;
  unitId: string;
  unitName: string;
  employeeId: string;
  employeeName: string;
  month: string;
  shifts: Array<{
    shift_date: string;
    starts_at: string;
    ends_at: string;
    break_starts_at: string | null;
    break_ends_at: string | null;
  }>;
  punches: Array<{ punch_date: string; punch_time: string }>;
  requests: MonthlyPointRequest[];
  vacations: Array<{ startDate: string; endDate: string }>;
};

export type MonthlyPointSources = { snapshot: MonthlyPointSnapshot; revision: string };

export type MonthlyClosingRow = {
  id: string;
  unit_id: string;
  employee_id: string;
  month_start: string;
  snapshot: MonthlyPointSnapshot;
  source_revision: string;
  closed_at: string;
  closed_by: string;
  closed_by_name: string;
  closing_note: string | null;
  reopened_at: string | null;
  reopened_by: string | null;
  reopened_by_name: string | null;
  reopen_reason: string | null;
};

export type MonthlyClosingTables = {
  employee_point_closings: { Row: MonthlyClosingRow; Insert: never; Update: never; Relationships: [] };
};

type ClosingScope = { request_unit_id: string; request_month: string };
export type MonthlyClosingFunctions = {
  get_monthly_point_sources: {
    Args: ClosingScope & { request_employee_id?: string };
    Returns: MonthlyPointSources[];
  };
  close_monthly_point: {
    Args: ClosingScope & { request_employee_id: string; expected_revision: string; closing_note?: string };
    Returns: boolean;
  };
  reopen_monthly_point: {
    Args: { request_unit_id: string; closing_id: string; reopen_reason: string };
    Returns: boolean;
  };
};
