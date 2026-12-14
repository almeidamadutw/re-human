"use server";

import { revalidatePath } from "next/cache";
import { getProfile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import {
  admissionBucket, admissionDocumentMimeTypes, admissionIdPattern, admissionPathPattern,
  maxAdmissionDocumentBytes, maxAdmissionDocumentFileName, maxAdmissionDocumentNote, maxAdmissionDocumentTitle,
  type AdmissionPrepareResult, type AdmissionRequestInput, type AdmissionResult,
  type AdmissionReviewInput, type AdmissionUploadInput,
} from "./types";

function refreshAdmission() {
  revalidatePath("/painel/checklist-admissao");
  revalidatePath("/painel/minha-admissao");
  revalidatePath("/painel");
}

async function access(unitId: string, role: "rh" | "colaborador") {
  const profile = await getProfile();
  if (profile?.role !== role || profile.unitId !== unitId) return null;
  return getAuthClient();
}

const denied = { ok: false, message: "Reabra o checklist com o acesso da unidade para continuar." } as const;
const changed = { ok: false, message: "O documento mudou ou ficou indisponível. Confira a situação atual.", refresh: true } as const;

function validId(value: unknown): value is string {
  return typeof value === "string" && admissionIdPattern.test(value);
}

export async function requestAdmissionDocument(unitId: string, input: AdmissionRequestInput): Promise<AdmissionResult> {
  const client = await access(unitId, "rh");
  if (!client) return denied;
  if (!input || !validId(input.id) || !validId(input.employeeId) || typeof input.title !== "string" ||
    !input.title.trim() || input.title.trim().length > maxAdmissionDocumentTitle || /[\x00-\x1f\x7f]/.test(input.title) ||
    typeof input.note !== "string" || input.note.trim().length > maxAdmissionDocumentNote) {
    return { ok: false, message: "Informe o colaborador e o nome do documento." };
  }
  const { data, error } = await client.rpc("request_admission_document", {
    request_id: input.id, record_id: input.employeeId, request_unit_id: unitId,
    document_title: input.title.trim(), request_note: input.note.trim() || undefined,
  });
  if (error || !data) return { ok: false, message: "Não foi possível solicitar este documento." };
  refreshAdmission();
  return { ok: true, message: "Documento solicitado." };
}

export async function prepareAdmissionUpload(unitId: string, input: AdmissionUploadInput): Promise<AdmissionPrepareResult> {
  const client = await access(unitId, "colaborador");
  if (!client) return denied;
  if (!input || !validId(input.id) || !validId(input.requestId) || typeof input.fileName !== "string" ||
    !input.fileName.trim() || input.fileName.trim().length > maxAdmissionDocumentFileName || /[\x00-\x1f\x7f/\\]/.test(input.fileName) ||
    !admissionDocumentMimeTypes.includes(input.mimeType) || !Number.isInteger(input.sizeBytes) ||
    input.sizeBytes < 1 || input.sizeBytes > maxAdmissionDocumentBytes) {
    return { ok: false, message: "Selecione um PDF, JPG ou PNG de até 10 MiB." };
  }
  const scope = { upload_id: input.id, request_unit_id: unitId };
  const { data: prepared, error } = await client.rpc("prepare_admission_upload", {
    ...scope, document_request_id: input.requestId, file_name: input.fileName.trim(), mime_type: input.mimeType, size_bytes: input.sizeBytes,
  });
  if (error) return { ok: false, message: "Não foi possível preparar o envio. Tente novamente." };
  if (!prepared) return changed;

  const path = `${input.requestId.toLowerCase()}/${input.id.toLowerCase()}`;
  const { data: ready, error: checkError } = await client.rpc("finalize_admission_upload", { ...scope, expected_path: path });
  if (checkError) return { ok: false, message: "Não foi possível conferir o arquivo. Tente novamente." };
  if (ready) {
    refreshAdmission();
    return { ok: true, ready: true };
  }
  const { data: upload, error: signError } = await client.storage.from(admissionBucket).createSignedUploadUrl(path);
  if (signError || !upload || upload.path !== path) return { ok: false, message: "Não foi possível autorizar o envio. Tente novamente." };
  return { ok: true, ready: false, path, token: upload.token };
}

export async function finalizeAdmissionUpload(unitId: string, id: string, path: string): Promise<AdmissionResult> {
  const client = await access(unitId, "colaborador");
  if (!client) return denied;
  if (!validId(id) || typeof path !== "string" || !admissionPathPattern.test(path) || !path.endsWith(`/${id.toLowerCase()}`)) {
    return { ok: false, message: "Confira o arquivo selecionado." };
  }
  const { data, error } = await client.rpc("finalize_admission_upload", { upload_id: id, request_unit_id: unitId, expected_path: path });
  if (error || !data) return { ok: false, message: "Não foi possível confirmar o arquivo. Tente enviar novamente.", refresh: true };
  refreshAdmission();
  return { ok: true, message: "Documento enviado para conferência." };
}

export async function reviewAdmissionDocument(unitId: string, input: AdmissionReviewInput): Promise<AdmissionResult> {
  const client = await access(unitId, "rh");
  if (!client) return denied;
  if (!input || !validId(input.id) || typeof input.expectedUpdatedAt !== "string" || !Number.isFinite(Date.parse(input.expectedUpdatedAt)) ||
    (input.status !== "conferido" && input.status !== "correcao") || typeof input.note !== "string" ||
    input.note.trim().length > maxAdmissionDocumentNote || (input.status === "correcao" && !input.note.trim())) {
    return { ok: false, message: "Confira a decisão e informe o motivo da correção quando necessário." };
  }
  const { data, error } = await client.rpc("review_admission_document", {
    request_id: input.id, request_unit_id: unitId, decision: input.status,
    expected_updated_at: input.expectedUpdatedAt, decision_note: input.note.trim() || undefined,
  });
  if (error) return { ok: false, message: "Não foi possível salvar a conferência. Tente novamente." };
  if (!data) return changed;
  refreshAdmission();
  return { ok: true, message: input.status === "conferido" ? "Documento conferido." : "Correção solicitada." };
}
