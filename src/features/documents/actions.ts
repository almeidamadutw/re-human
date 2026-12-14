"use server";

import { revalidatePath } from "next/cache";
import { getProfile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import {
  documentBucket, documentCategories, documentIdPattern, documentMimeTypes, maxDocumentBytes,
  type DocumentResult, type DocumentUploadInput, type PrepareDocumentResult,
} from "./types";

async function getRhClient(unitId: string) {
  const profile = await getProfile();
  if (profile?.role !== "rh" || profile.unitId !== unitId) return null;
  return getAuthClient();
}

const invalidAccess = { ok: false, message: "Reabra Documentos com o acesso de RH da unidade." } as const;

function refreshDocuments() {
  revalidatePath("/painel/documentos");
  revalidatePath("/painel/meus-documentos");
}

export async function prepareDocument(unitId: string, input: DocumentUploadInput): Promise<PrepareDocumentResult> {
  const client = await getRhClient(unitId);
  if (!client) return invalidAccess;
  if (!input || typeof input.id !== "string" || !documentIdPattern.test(input.id) ||
    typeof input.employeeId !== "string" || !documentIdPattern.test(input.employeeId) ||
    typeof input.title !== "string" || !input.title.trim() || input.title.trim().length > 120 ||
    typeof input.category !== "string" || !Object.hasOwn(documentCategories, input.category)) {
    return { ok: false, message: "Confira o colaborador, a categoria e o título do documento." };
  }
  if (typeof input.fileName !== "string" || !input.fileName.trim() || input.fileName.length > 180 ||
    /[\x00-\x1f\x7f/\\]/.test(input.fileName) || !documentMimeTypes.includes(input.mimeType) ||
    !Number.isInteger(input.sizeBytes) || input.sizeBytes < 1 || input.sizeBytes > maxDocumentBytes) {
    return { ok: false, message: "Selecione um PDF, JPG ou PNG de até 10 MB com nome válido." };
  }
  const { data: created, error } = await client.rpc("create_employee_document", {
    document_id: input.id, record_id: input.employeeId, request_unit_id: unitId,
    document_title: input.title.trim(), document_category: input.category, file_name: input.fileName.trim(),
    mime_type: input.mimeType, size_bytes: input.sizeBytes,
  });
  if (error || !created) return { ok: false, message: "Não foi possível preparar o documento para este colaborador." };

  // A prior upload may have succeeded even if the browser missed its response.
  const { data: ready, error: statusError } = await client.rpc("finalize_employee_document", {
    document_id: input.id, request_unit_id: unitId,
  });
  if (statusError) return { ok: false, message: "Não foi possível conferir o envio. Tente novamente." };
  if (ready) {
    refreshDocuments();
    return { ok: true, ready: true };
  }
  const { data: upload, error: signError } = await client.storage.from(documentBucket)
    .createSignedUploadUrl(`${input.employeeId.toLowerCase()}/${input.id.toLowerCase()}`);
  if (signError || !upload) return { ok: false, message: "Não foi possível autorizar o envio. Tente novamente." };
  return { ok: true, ready: false, path: upload.path, token: upload.token };
}

export async function finalizeDocument(unitId: string, id: string): Promise<DocumentResult> {
  const client = await getRhClient(unitId);
  if (!client) return invalidAccess;
  if (typeof id !== "string" || !documentIdPattern.test(id)) return { ok: false, message: "Documento inválido." };
  const { data, error } = await client.rpc("finalize_employee_document", { document_id: id, request_unit_id: unitId });
  if (error || !data) return { ok: false, message: "Não foi possível confirmar o arquivo. Tente enviar novamente." };
  refreshDocuments();
  return { ok: true, message: "Documento disponível para o colaborador." };
}
