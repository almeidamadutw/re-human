import type { AdmissionTables, AdmissionFunctions } from "./admission-database";
import type { SetupChange, TeamPerson } from "@/features/team-setup/types";
import type { MonthlyClosingTables, MonthlyClosingFunctions } from "./monthly-closing-database";
import type { ScheduleClockTables, ScheduleClockFunctions } from "./schedule-clock-database";
import type { VacationPlanningTables, VacationPlanningFunctions } from "./vacation-planning-database";

export type Role = "rh" | "colaborador";
export type EmployeeRequestType = "ajuste-ponto" | "compensacao";
export type EmployeeRequestStatus = "pendente" | "aprovada" | "recusada";
export type PointAdjustmentOperation = "adicionar" | "substituir" | "remover";
export type CompanySalaryPeriod = "mensal" | "quinzenal" | "semanal" | "diaria" | "hora";
export type EmployeeVacationStatus = "pendente" | "aprovada" | "recusada" | "cancelada";
export type EmployeeOccurrenceType = "falta" | "atraso" | "saida_antecipada" | "outro";
export type EmployeeOccurrenceStatus = "aguardando_justificativa" | "em_analise" | "justificada" | "nao_justificada" | "cancelada";
export type EmployeeDocumentCategory = "contrato" | "termo" | "holerite" | "comprovante" | "outro";
export type RecruitmentVacancyStatus = "aberto" | "encerrado";
export type RecruitmentApplicationStatus = "recebida" | "em_analise" | "entrevista" | "aprovada" | "recusada";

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

type AttendancePunchRow = {
  unit_id: string;
  employee_id: string;
  punch_date: string;
  punch_time: string;
  imported_at: string;
  imported_by: string | null;
};

type AttendancePunchInput = Pick<AttendancePunchRow, "employee_id" | "punch_date" | "punch_time">;

type EmployeeRequestRow = {
  id: string;
  employee_id: string;
  employee_name: string;
  unit_id: string;
  request_type: EmployeeRequestType;
  request_date: string;
  reason: string;
  requested_minutes: number | null;
  requested_time: string | null;
  status: EmployeeRequestStatus;
  created_at: string;
  decided_at: string | null;
  decided_by: string | null;
  decided_by_name: string | null;
  decision_note: string | null;
  adjustment_operation: PointAdjustmentOperation | null;
  original_punch_time: string | null;
  effective_punch_time: string | null;
  adjustment_recorded_at: string | null;
  adjustment_recorded_by: string | null;
  adjustment_recorded_by_name: string | null;
};

type HourBankSources = {
  shifts: Array<ShiftTimes & Pick<ShiftRow, "employee_id" | "shift_date">>;
  punches: AttendancePunchInput[];
  vacations: Array<{ employee_id: string; start_date: string; end_date: string }>;
  requests: Array<Pick<EmployeeRequestRow,
    "id" | "employee_id" | "request_type" | "request_date" | "decided_at" | "requested_minutes"
    | "adjustment_operation" | "original_punch_time" | "effective_punch_time" | "adjustment_recorded_at"
  >>;
};

type EmployeeRecordRow = {
  access_only_since: string | null;
  id: string;
  unit_id: string;
  profile_id: string | null;
  full_name: string;
  job_title: string | null;
  department: string | null;
  registration_number: string | null;
  admission_date: string | null;
  employment_type: string | null;
  supervisor_name: string | null;
  weekly_minutes: number | null;
  active: boolean;
  created_at: string;
  updated_at: string;
  created_by: string;
  updated_by: string;
};

type EmployeeVacationRow = {
  id: string;
  employee_id: string;
  start_date: string;
  end_date: string;
  status: EmployeeVacationStatus;
  note: string | null;
  created_at: string;
  created_by: string;
  created_by_name: string;
  decided_at: string | null;
  decided_by: string | null;
  decided_by_name: string | null;
  decision_note: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
  cancelled_by_name: string | null;
  cancellation_note: string | null;
};

type EmployeeOccurrenceRow = {
  id: string;
  employee_id: string;
  occurrence_date: string;
  occurrence_type: EmployeeOccurrenceType;
  minutes: number | null;
  note: string | null;
  status: EmployeeOccurrenceStatus;
  created_at: string;
  created_by: string;
  created_by_name: string;
  justification: string | null;
  submitted_at: string | null;
  submitted_by: string | null;
  submitted_by_name: string | null;
  decision_note: string | null;
  decided_at: string | null;
  decided_by: string | null;
  decided_by_name: string | null;
  cancellation_note: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
  cancelled_by_name: string | null;
  cancelled_from_status: Exclude<EmployeeOccurrenceStatus, "cancelada"> | null;
};

type EmployeeDocumentRow = {
  id: string;
  employee_id: string;
  object_name: string;
  title: string;
  category: EmployeeDocumentCategory;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  status: "pendente" | "disponivel";
  created_at: string;
  created_by: string;
  created_by_name: string;
  available_at: string | null;
};

type RecruitmentVacancyRow = {
  id: string;
  unit_id: string;
  title: string;
  description: string;
  status: RecruitmentVacancyStatus;
  created_at: string;
  created_by: string;
  created_by_name: string;
  updated_at: string;
  updated_by: string;
  updated_by_name: string;
  closed_at: string | null;
};

type RecruitmentApplicationRow = {
  id: string;
  unit_id: string;
  vacancy_id: string;
  employee_id: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  note: string | null;
  status: RecruitmentApplicationStatus;
  cv_object_name: string | null;
  cv_file_name: string | null;
  cv_mime_type: string | null;
  cv_size_bytes: number | null;
  cv_available_at: string | null;
  created_at: string;
  created_by: string;
  created_by_name: string;
  updated_at: string;
  updated_by: string;
  updated_by_name: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  reviewed_by_name: string | null;
};

type CompanyBenefit = { name: string; amountCents: number | null };
type CompanySettingsData = {
  salaryCents: number | null;
  salaryPeriod: CompanySalaryPeriod | null;
  transportCents: number | null;
  benefits: CompanyBenefit[];
  updatedAt: string;
};
type CompanyCommissionData = {
  id: string;
  amountCents: number;
  reference: string | null;
  updatedAt: string;
  cancelledAt: string | null;
};

export type Database = {
  public: {
    Tables: AdmissionTables & MonthlyClosingTables & ScheduleClockTables & VacationPlanningTables & {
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
      attendance_punches: {
        Row: AttendancePunchRow;
        Insert: AttendancePunchInput & Pick<AttendancePunchRow, "unit_id">;
        Update: Record<string, never>;
        Relationships: [];
      };
      employee_requests: {
        Row: EmployeeRequestRow;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      employee_records: {
        Row: EmployeeRecordRow;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      employee_vacations: {
        Row: EmployeeVacationRow;
        Insert: never;
        Update: never;
        Relationships: [{
          foreignKeyName: "employee_vacations_employee_id_fkey";
          columns: ["employee_id"];
          isOneToOne: false;
          referencedRelation: "employee_records";
          referencedColumns: ["id"];
        }];
      };
      employee_occurrences: {
        Row: EmployeeOccurrenceRow;
        Insert: never;
        Update: never;
        Relationships: [{
          foreignKeyName: "employee_occurrences_employee_id_fkey";
          columns: ["employee_id"];
          isOneToOne: false;
          referencedRelation: "employee_records";
          referencedColumns: ["id"];
        }];
      };
      employee_documents: {
        Row: EmployeeDocumentRow;
        Insert: never;
        Update: never;
        Relationships: [{
          foreignKeyName: "employee_documents_employee_id_fkey";
          columns: ["employee_id"];
          isOneToOne: false;
          referencedRelation: "employee_records";
          referencedColumns: ["id"];
        }];
      };
      recruitment_vacancies: {
        Row: RecruitmentVacancyRow;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      recruitment_applications: {
        Row: RecruitmentApplicationRow;
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "recruitment_applications_vacancy_id_fkey";
            columns: ["vacancy_id", "unit_id"];
            isOneToOne: false;
            referencedRelation: "recruitment_vacancies";
            referencedColumns: ["id", "unit_id"];
          },
          {
            foreignKeyName: "recruitment_applications_employee_id_fkey";
            columns: ["employee_id"];
            isOneToOne: false;
            referencedRelation: "employee_records";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: AdmissionFunctions & MonthlyClosingFunctions & ScheduleClockFunctions & VacationPlanningFunctions & {
      get_team_setup: {
        Args: { request_unit_id: string; month_start: string };
        Returns: TeamPerson[] | null;
      };
      initialize_employee_team: {
        Args: { request_unit_id: string; changes: SetupChange[]; balance_date?: string };
        Returns: { created: number; balances: number };
      };
      process_attendance_punch_import: {
        Args: { request_unit_id: string; request_punches: AttendancePunchInput[]; commit_import: boolean };
        Returns: number;
      };
      create_employee_request: {
        Args: {
          request_id: string;
          request_unit_id: string;
          request_type: EmployeeRequestType;
          request_date: string;
          request_reason: string;
          request_minutes?: number;
          request_time?: string;
        };
        Returns: boolean;
      };
      decide_employee_request: {
        Args: {
          request_id: string;
          request_unit_id: string;
          decision_status: Exclude<EmployeeRequestStatus, "pendente">;
          decision_note: string;
        };
        Returns: boolean;
      };
      record_employee_point_adjustment: {
        Args: {
          request_id: string;
          request_unit_id: string;
          operation: PointAdjustmentOperation;
          original_time?: string;
          effective_time?: string;
          approve_pending?: boolean;
          decision_note?: string;
        };
        Returns: boolean;
      };
      get_hour_bank_inputs: {
        Args: { request_unit_id: string; source_before: string; request_employee_id?: string };
        Returns: HourBankSources;
      };
      save_employee_record: {
        Args: {
          record_id: string;
          request_unit_id: string;
          record_name: string;
          record_active: boolean;
          record_position?: string;
          record_department?: string;
          record_registration?: string;
          record_admission_date?: string;
          record_employment_type?: string;
          record_supervisor?: string;
          record_weekly_minutes?: number;
          record_profile_id?: string;
          expected_updated_at?: string;
        };
        Returns: boolean;
      };
      get_employee_private_details: {
        Args: { record_id: string; request_unit_id: string };
        Returns: { details: Record<string, string>; updatedAt: string } | null;
      };
      save_employee_profile: {
        Args: {
          record_id: string;
          request_unit_id: string;
          record_name: string;
          record_active: boolean;
          record_position?: string;
          record_department?: string;
          record_admission_date?: string;
          record_employment_type?: string;
          record_supervisor?: string;
          record_weekly_minutes?: number;
          record_profile_id?: string;
          expected_updated_at?: string;
          record_details?: Record<string, string>;
        };
        Returns: boolean;
      };
      get_employee_company_data: {
        Args: { record_id: string; request_unit_id: string; request_competence: string };
        Returns: { settings: CompanySettingsData | null; commissions: CompanyCommissionData[] } | null;
      };
      save_employee_company_details: {
        Args: {
          record_id: string;
          request_unit_id: string;
          expected_updated_at?: string;
          salary_cents?: number;
          salary_period?: CompanySalaryPeriod;
          transport_cents?: number;
          benefits?: CompanyBenefit[];
        };
        Returns: boolean;
      };
      save_employee_commission: {
        Args: {
          commission_id: string;
          record_id: string;
          request_unit_id: string;
          request_competence: string;
          amount_cents: number;
          reference?: string;
          expected_updated_at?: string;
        };
        Returns: boolean;
      };
      cancel_employee_commission: {
        Args: {
          commission_id: string;
          record_id: string;
          request_unit_id: string;
          request_competence: string;
          expected_updated_at: string;
        };
        Returns: boolean;
      };
      create_employee_vacation: {
        Args: {
          request_id: string;
          record_id: string;
          request_unit_id: string;
          starts_on: string;
          ends_on: string;
          request_note?: string;
        };
        Returns: boolean;
      };
      update_employee_vacation: {
        Args: {
          request_id: string;
          request_unit_id: string;
          new_status: Exclude<EmployeeVacationStatus, "pendente">;
          expected_status: "pendente" | "aprovada";
          request_note?: string;
        };
        Returns: boolean;
      };
      create_employee_occurrence: {
        Args: {
          request_id: string;
          record_id: string;
          request_unit_id: string;
          occurs_on: string;
          request_type: EmployeeOccurrenceType;
          request_minutes?: number;
          request_note?: string;
        };
        Returns: boolean;
      };
      update_employee_occurrence: {
        Args: {
          request_id: string;
          request_unit_id: string;
          new_status: Exclude<EmployeeOccurrenceStatus, "aguardando_justificativa">;
          expected_status: Exclude<EmployeeOccurrenceStatus, "cancelada">;
          request_note?: string;
        };
        Returns: boolean;
      };
      create_employee_document: {
        Args: {
          document_id: string;
          record_id: string;
          request_unit_id: string;
          document_title: string;
          document_category: EmployeeDocumentCategory;
          file_name: string;
          mime_type: string;
          size_bytes: number;
        };
        Returns: boolean;
      };
      finalize_employee_document: {
        Args: { document_id: string; request_unit_id: string };
        Returns: boolean;
      };
      create_recruitment_vacancy: {
        Args: { vacancy_id: string; request_unit_id: string; vacancy_title: string; vacancy_description: string };
        Returns: boolean;
      };
      update_recruitment_vacancy: {
        Args: {
          vacancy_id: string;
          request_unit_id: string;
          vacancy_title: string;
          vacancy_description: string;
          expected_updated_at: string;
        };
        Returns: boolean;
      };
      set_recruitment_vacancy_status: {
        Args: {
          vacancy_id: string;
          request_unit_id: string;
          new_status: RecruitmentVacancyStatus;
          expected_updated_at: string;
        };
        Returns: boolean;
      };
      create_recruitment_application: {
        Args: {
          application_id: string;
          request_vacancy_id: string;
          request_unit_id: string;
          candidate_name?: string;
          candidate_email?: string;
          candidate_phone?: string;
          candidate_note?: string;
          file_name?: string;
          mime_type?: string;
          size_bytes?: number;
        };
        Returns: boolean;
      };
      prepare_recruitment_cv: {
        Args: { application_id: string; request_unit_id: string; file_name: string; mime_type: string; size_bytes: number };
        Returns: boolean;
      };
      finalize_recruitment_cv: {
        Args: { application_id: string; request_unit_id: string; expected_object_name?: string };
        Returns: boolean;
      };
      update_recruitment_application: {
        Args: {
          application_id: string;
          request_unit_id: string;
          new_status: RecruitmentApplicationStatus;
          expected_status: RecruitmentApplicationStatus;
          expected_updated_at: string;
        };
        Returns: boolean;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
