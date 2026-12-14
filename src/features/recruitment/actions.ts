"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/auth/database";
import { getProfile } from "@/lib/auth/profile";
import { getAuthClient } from "@/lib/auth/server";
import {
  applicationStatuses,
  maxCandidateEmail,
  maxCandidateName,
  maxCandidateNote,
  maxCandidatePhone,
  maxRecruitmentCvBytes,
  maxRecruitmentCvFileName,
  maxVacancyDescription,
  maxVacancyTitle,
  recruitmentCvBucket,
  recruitmentCvMimeType,
  recruitmentIdPattern,
  vacancyStatuses,
  type ApplicationInput,
  type ApplicationStatusInput,
  type CvAttachmentInput,
  type CvInput,
  type PrepareApplicationResult,
  type RecruitmentResult,
  type VacancyEditInput,
  type VacancyInput,
  type VacancyStatusInput,
} from "./types";

const invalidAccess = { ok: false, message: "Reabra a tela de vagas com a unidade correta selecionada." } as const;
const inactiveProfile = "Peça ao RH para vincular seu perfil a uma ficha de colaborador ativa desta unidade.";
const vacancyChanged = "A vaga mudou. Confira a versão atual e tente novamente.";
const applicationChanged = "A candidatura mudou. Confira a situação atual e tente novamente.";

async function getScopedClient(unitId: string, requiresRh = false) {
  const profile = await getProfile();
  if (!profile || profile.unitId !== unitId || (requiresRh && profile.role !== "rh")) return null;
  const client = await getAuthClient();
  return client ? { client, profile } : null;
}

function refreshRecruitment() {
  revalidatePath("/painel/curriculos-e-vagas");
  revalidatePath("/painel/vagas");
}

function done(message: string): RecruitmentResult {
  refreshRecruitment();
  return { ok: true, message };
}

function stale(message: string): RecruitmentResult {
  refreshRecruitment();
  return { ok: false, message, refresh: true };
}

function isVersion(value: unknown): value is string {
  return typeof value === "string" && value.length <= 64 && Number.isFinite(Date.parse(value));
}

function vacancyFields(input: VacancyInput) {
  if (!input || typeof input.id !== "string" || !recruitmentIdPattern.test(input.id) ||
    typeof input.title !== "string" || typeof input.description !== "string") return null;
  const title = input.title.trim();
  const description = input.description.trim();
  if (!title || title.length > maxVacancyTitle || !description || description.length > maxVacancyDescription) return null;
  return { vacancy_id: input.id, vacancy_title: title, vacancy_description: description };
}

export async function createVacancy(unitId: string, input: VacancyInput): Promise<RecruitmentResult> {
  const access = await getScopedClient(unitId, true);
  if (!access) return invalidAccess;
  const fields = vacancyFields(input);
  if (!fields) return { ok: false, message: "Confira o título e a descrição da vaga." };
  const { data, error } = await access.client.rpc("create_recruitment_vacancy", { ...fields, request_unit_id: unitId });
  if (error || !data) return { ok: false, message: "Não foi possível cadastrar a vaga. Tente novamente." };
  return done("Vaga publicada na unidade.");
}

export async function updateVacancy(unitId: string, input: VacancyEditInput): Promise<RecruitmentResult> {
  const access = await getScopedClient(unitId, true);
  if (!access) return invalidAccess;
  const fields = vacancyFields(input);
  if (!fields || !isVersion(input.updatedAt)) return { ok: false, message: "Confira o título e a descrição da vaga." };
  const { data, error } = await access.client.rpc("update_recruitment_vacancy", {
    ...fields, request_unit_id: unitId, expected_updated_at: input.updatedAt,
  });
  if (error) return { ok: false, message: "Não foi possível editar a vaga. Tente novamente." };
  if (!data) return stale(vacancyChanged);
  return done("Vaga atualizada.");
}

export async function changeVacancyStatus(unitId: string, input: VacancyStatusInput): Promise<RecruitmentResult> {
  const access = await getScopedClient(unitId, true);
  if (!access) return invalidAccess;
  if (!input || typeof input.id !== "string" || !recruitmentIdPattern.test(input.id) ||
    !Object.hasOwn(vacancyStatuses, input.status) || !isVersion(input.updatedAt)) {
    return { ok: false, message: "Confira a situação da vaga." };
  }
  const { data, error } = await access.client.rpc("set_recruitment_vacancy_status", {
    vacancy_id: input.id, request_unit_id: unitId, new_status: input.status, expected_updated_at: input.updatedAt,
  });
  if (error) return { ok: false, message: "Não foi possível alterar a situação da vaga." };
  if (!data) return stale(vacancyChanged);
  return done(input.status === "aberto" ? "Vaga reaberta." : "Vaga encerrada.");
}

function readCv(cv: CvInput) {
  if (!cv || typeof cv.fileName !== "string" || !cv.fileName.trim() || cv.fileName.length > maxRecruitmentCvFileName ||
    /[\x00-\x1f\x7f/\\]/.test(cv.fileName) || cv.mimeType !== recruitmentCvMimeType ||
    !Number.isInteger(cv.sizeBytes) || cv.sizeBytes < 1 || cv.sizeBytes > maxRecruitmentCvBytes) return null;
  return { file_name: cv.fileName.trim(), mime_type: cv.mimeType, size_bytes: cv.sizeBytes };
}

async function authorizeCvUpload(client: SupabaseClient<Database>, unitId: string, id: string, cv: ReturnType<typeof readCv>): Promise<PrepareApplicationResult> {
  if (!cv) return { ok: false, message: "Selecione um PDF de até 10 MB com nome válido." };
  const scope = { application_id: id, request_unit_id: unitId };
  const { data: prepared, error } = await client.rpc("prepare_recruitment_cv", { ...scope, ...cv });
  if (error || !prepared) return { ok: false, message: "Não foi possível preparar o currículo. Confira o arquivo selecionado e a candidatura." };

  const { data: application, error: queryError } = await client.from("recruitment_applications")
    .select("cv_object_name").eq("id", id).eq("unit_id", unitId)
    .eq("cv_file_name", cv.file_name).eq("cv_mime_type", cv.mime_type).eq("cv_size_bytes", cv.size_bytes).maybeSingle();
  if (queryError || !application?.cv_object_name) {
    return { ok: false, message: "O arquivo preparado mudou. Atualize a candidatura e tente novamente.", refresh: true };
  }
  const path = application.cv_object_name;
  const { data: ready, error: finalizeError } = await client.rpc("finalize_recruitment_cv", {
    ...scope, expected_object_name: path,
  });
  if (finalizeError) return { ok: false, message: "Não foi possível conferir o envio do currículo. Tente novamente.", refresh: true };
  if (ready) {
    refreshRecruitment();
    return { ok: true, ready: true };
  }

  const { data: upload, error: signError } = await client.storage.from(recruitmentCvBucket).createSignedUploadUrl(path);
  if (signError || !upload) return { ok: false, message: "Não foi possível autorizar o envio. Tente novamente.", refresh: true };
  return { ok: true, ready: false, path: upload.path, token: upload.token };
}

function optionalText(value: unknown, maxLength: number) {
  if (value === undefined) return "";
  if (typeof value !== "string" || value.trim().length > maxLength) return null;
  return value.trim();
}

export async function prepareApplication(unitId: string, input: ApplicationInput): Promise<PrepareApplicationResult> {
  const access = await getScopedClient(unitId);
  if (!access) return invalidAccess;
  if (!input || typeof input.id !== "string" || !recruitmentIdPattern.test(input.id) ||
    typeof input.vacancyId !== "string" || !recruitmentIdPattern.test(input.vacancyId)) {
    return { ok: false, message: "Selecione uma vaga válida." };
  }
  const note = optionalText(input.note, maxCandidateNote);
  if (note === null) return { ok: false, message: "Confira a observação da candidatura." };
  const cv = input.cv === undefined ? undefined : readCv(input.cv);
  if (cv === null) return { ok: false, message: "Selecione um PDF de até 10 MB com nome válido." };

  const { client, profile } = access;
  let employeeId: string | undefined;
  let external: { candidate_name: string; candidate_email?: string; candidate_phone?: string } | undefined;
  if (profile.role === "rh") {
    const name = optionalText(input.name, maxCandidateName);
    const email = optionalText(input.email, maxCandidateEmail);
    const phone = optionalText(input.phone, maxCandidatePhone);
    if (!name || email === null || phone === null || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      return { ok: false, message: "Confira o nome, o e-mail e o telefone da pessoa candidata." };
    }
    external = { candidate_name: name, candidate_email: email || undefined, candidate_phone: phone || undefined };
  } else {
    const { data, error } = await client.from("employee_records").select("id")
      .eq("unit_id", unitId).eq("profile_id", profile.id).eq("active", true).maybeSingle();
    if (error) return { ok: false, message: "Não foi possível conferir a ficha do colaborador. Tente novamente." };
    if (!data) return { ok: false, message: inactiveProfile };
    employeeId = data.id;
  }

  const { data: created, error } = await client.rpc("create_recruitment_application", {
    application_id: input.id, request_vacancy_id: input.vacancyId, request_unit_id: unitId, candidate_note: note || undefined,
    ...external,
  });
  if (error || !created) {
    if (employeeId) {
      const { data: prior } = await client.from("recruitment_applications").select("id")
        .eq("unit_id", unitId).eq("vacancy_id", input.vacancyId).eq("employee_id", employeeId).maybeSingle();
      if (prior) {
        refreshRecruitment();
        return { ok: false, message: "Você já tem uma candidatura para esta vaga. Consulte a candidatura para continuar.", refresh: true };
      }
    }
    return { ok: false, message: "Não foi possível registrar a candidatura. Confira se a vaga está aberta." };
  }

  refreshRecruitment();
  if (!cv) return { ok: true, ready: true };
  const result = await authorizeCvUpload(client, unitId, input.id, cv);
  if (!result.ok) {
    return { ok: false, message: "A candidatura foi registrada. Abra a candidatura para concluir o envio do currículo.", refresh: true };
  }
  return result;
}

export async function prepareCv(unitId: string, input: CvAttachmentInput): Promise<PrepareApplicationResult> {
  const access = await getScopedClient(unitId);
  if (!access) return invalidAccess;
  if (!input || typeof input.id !== "string" || !recruitmentIdPattern.test(input.id)) {
    return { ok: false, message: "Selecione uma candidatura válida." };
  }
  return authorizeCvUpload(access.client, unitId, input.id, readCv(input.cv));
}

export async function finalizeCv(unitId: string, id: string, path: string): Promise<RecruitmentResult> {
  const access = await getScopedClient(unitId);
  if (!access) return invalidAccess;
  const segments = typeof path === "string" ? path.split("/") : [];
  if (typeof id !== "string" || !recruitmentIdPattern.test(id) || segments.length < 2 || segments.length > 3 ||
    !segments.every((segment) => recruitmentIdPattern.test(segment)) || segments[1] !== id.toLowerCase()) {
    return { ok: false, message: "Candidatura ou currículo inválido." };
  }
  const { data, error } = await access.client.rpc("finalize_recruitment_cv", {
    application_id: id, request_unit_id: unitId, expected_object_name: path,
  });
  if (error || !data) return { ok: false, message: "Não foi possível confirmar o currículo. Tente novamente." };
  return done("Currículo anexado à candidatura.");
}

export async function updateApplication(unitId: string, input: ApplicationStatusInput): Promise<RecruitmentResult> {
  const access = await getScopedClient(unitId, true);
  if (!access) return invalidAccess;
  if (!input || typeof input.id !== "string" || !recruitmentIdPattern.test(input.id) ||
    !Object.hasOwn(applicationStatuses, input.status) || !Object.hasOwn(applicationStatuses, input.expectedStatus) ||
    !isVersion(input.updatedAt)) return { ok: false, message: "Confira a situação da candidatura." };
  const { data, error } = await access.client.rpc("update_recruitment_application", {
    application_id: input.id, request_unit_id: unitId, new_status: input.status,
    expected_status: input.expectedStatus, expected_updated_at: input.updatedAt,
  });
  if (error) return { ok: false, message: "Não foi possível atualizar a candidatura." };
  if (!data) return stale(applicationChanged);
  return done("Candidatura atualizada.");
}
