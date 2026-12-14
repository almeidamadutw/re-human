export type AdmissionStatus = "solicitado" | "enviado" | "conferido" | "correcao";

type AdmissionRequestRow = {
  id: string;
  employee_id: string;
  unit_id: string;
  title: string;
  note: string | null;
  status: AdmissionStatus;
  created_at: string;
  created_by: string;
  updated_at: string;
};

type AdmissionUploadRow = {
  id: string;
  request_id: string;
  object_name: string;
  request_version: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
  created_by: string;
  available_at: string | null;
};

type AdmissionEventRow = {
  id: string;
  request_id: string;
  kind: AdmissionStatus;
  actor_id: string;
  actor_name: string;
  note: string | null;
  upload_id: string | null;
  created_at: string;
};

type EmployeeRelationship = {
  foreignKeyName: "admission_document_requests_employee_id_fkey";
  columns: ["employee_id"];
  isOneToOne: false;
  referencedRelation: "employee_records";
  referencedColumns: ["id"];
};

type RequestRelationship<Name extends string> = {
  foreignKeyName: Name;
  columns: ["request_id"];
  isOneToOne: false;
  referencedRelation: "admission_document_requests";
  referencedColumns: ["id"];
};

export type AdmissionTables = {
  admission_document_requests: {
    Row: AdmissionRequestRow;
    Insert: never;
    Update: never;
    Relationships: [EmployeeRelationship];
  };
  admission_document_uploads: {
    Row: AdmissionUploadRow;
    Insert: never;
    Update: never;
    Relationships: [RequestRelationship<"admission_document_uploads_request_id_fkey">];
  };
  admission_document_events: {
    Row: AdmissionEventRow;
    Insert: never;
    Update: never;
    Relationships: [
      RequestRelationship<"admission_document_events_request_id_fkey">,
      {
        foreignKeyName: "admission_document_events_request_id_upload_id_fkey";
        columns: ["request_id", "upload_id"];
        isOneToOne: false;
        referencedRelation: "admission_document_uploads";
        referencedColumns: ["request_id", "id"];
      },
    ];
  };
};

export type AdmissionFunctions = {
  get_admission_readiness: {
    Args: { record_id: string; request_unit_id: string };
    Returns: Record<string, boolean> | null;
  };
  request_admission_document: {
    Args: { request_id: string; record_id: string; request_unit_id: string; document_title: string; request_note?: string };
    Returns: boolean;
  };
  prepare_admission_upload: {
    Args: { upload_id: string; document_request_id: string; request_unit_id: string; file_name: string; mime_type: string; size_bytes: number };
    Returns: boolean;
  };
  finalize_admission_upload: {
    Args: { upload_id: string; request_unit_id: string; expected_path: string };
    Returns: boolean;
  };
  review_admission_document: {
    Args: { request_id: string; request_unit_id: string; decision: "conferido" | "correcao"; expected_updated_at: string; decision_note?: string };
    Returns: boolean;
  };
};
