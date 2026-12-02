import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { roles, units, type RequestPayload } from "@/lib/central-support/protocol";

type Admin = SupabaseClient;
type Mutation = Extract<RequestPayload, { operationId: string }>;
type AuditOutcome = "failed" | "unknown" | "succeeded";

export class BridgeFailure extends Error {
  constructor(message: string, public status = 503, public outcome: AuditOutcome = "failed") {
    super(message);
  }
}

export function getAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new BridgeFailure("A conexão administrativa do RE-HUMAN está indisponível.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

export async function listAccounts(admin: Admin, unit: Mutation["unit"]) {
  const { data, error } = await admin.rpc("central_support_rh_accounts", { unit_code: unit });
  if (error) throw new BridgeFailure("Não foi possível carregar as contas do RE-HUMAN.");
  return {
    ok: true,
    roles: Object.entries(roles).map(([value, label]) => ({ value, label })),
    accountEditableFields: ["name", "role", "status"],
    accountCodeKinds: [{ value: "reset", label: "Recuperar acesso" }],
    accountFields: [{
      key: "target_unit",
      label: "Unidade de destino",
      type: "select",
      actions: ["account.update"],
      options: Object.entries(units).map(([value, label]) => ({ value, label })),
    }],
    capabilities: ["account.create", "account.update", "account.code"],
    accounts: data ?? [],
  };
}

function fingerprint(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

async function getAccount(admin: Admin, unit: Mutation["unit"], id: string) {
  const { data, error } = await admin.rpc("central_support_rh_accounts", { unit_code: unit, target_id: id }).maybeSingle<{
    id: string;
    email: string | null;
    status: "active" | "inactive";
  }>();
  if (error) throw new BridgeFailure("Não foi possível consultar o acesso.");
  if (!data || !data.email) throw new BridgeFailure("Conta indisponível na unidade selecionada.", 404);
  return { id: data.id, status: data.status, email: data.email.trim().toLowerCase() };
}

async function applyProfile(admin: Admin, request: Extract<Mutation, { action: "account.create" | "account.update" }>, id: string, outcome: AuditOutcome) {
  const { data } = request;
  const { error } = await admin.rpc("central_support_rh_apply", {
    op_id: request.operationId,
    target_id: id,
    target_name: data.name,
    target_role: data.role,
    target_status: data.status,
    target_unit: request.action === "account.update" ? request.data.targetUnit : null,
  });
  if (error?.code === "PT404") throw new BridgeFailure(error.message, 404, outcome);
  if (error?.code === "PT409") throw new BridgeFailure(error.message, 409, outcome);
  if (error) throw new BridgeFailure("Não foi possível atualizar o perfil do RE-HUMAN.", 503, outcome);
}

async function issuePasswordCode(admin: Admin, email: string) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email });
  if (error || !data.properties.email_otp) {
    throw new BridgeFailure("Não foi possível confirmar a emissão. Confira o acesso antes de gerar outro código.", 503, "unknown");
  }
  return data.properties.email_otp;
}

async function finish(admin: Admin, operationId: string, outcome: AuditOutcome, accountId: string | null) {
  const { error, data } = await admin.rpc("central_support_rh_finish", {
    op_id: operationId, result: outcome, target_id: accountId,
  });
  if (error || !data) throw new BridgeFailure("Não foi possível confirmar o histórico da operação.", 503, "unknown");
}

function checkOperationState(result: unknown) {
  if (result === "succeeded") return { message: "Esta operação já foi concluída." };
  throw new BridgeFailure(
    result === "running" ? "Já existe uma operação em andamento para este acesso."
      : "Confira o resultado anterior antes de iniciar outra operação para este acesso.",
    409,
  );
}

export async function applyAccount(admin: Admin, request: Mutation) {
  const { action, unit, operationId } = request;
  const operation = {
    op_id: operationId, related_ticket: request.ticketId, operator_id: request.actorId,
    op_action: action, unit_code: unit, input_fingerprint: fingerprint(JSON.stringify(request.data)),
  };
  const { data: previous, error: previousError } = await admin.rpc("central_support_rh_operation", operation);
  if (previousError) throw new BridgeFailure("Não foi possível consultar a operação de acesso.");
  if (previous) return checkOperationState(previous);
  const target = action === "account.create" ? null : await getAccount(admin, unit, request.data.id);
  const key = action === "account.create" ? request.data.email : target?.email;
  if (!key) throw new BridgeFailure("O e-mail da conta está indisponível.", 404);
  const { data: result, error: claimError } = await admin.rpc("central_support_rh_claim", {
    ...operation, account_key: fingerprint(key),
  });
  if (claimError) throw new BridgeFailure("Não foi possível registrar a operação de acesso.");
  if (result !== "acquired") return checkOperationState(result);

  let id = target?.id ?? null;
  let outcome: AuditOutcome = "failed";
  try {
    if (action === "account.update") {
      if (request.data.email && request.data.email !== key) {
        throw new BridgeFailure("O e-mail identifica a conta. Altere nome, perfil, situação ou unidade.", 400);
      }
      await applyProfile(admin, request, request.data.id, "unknown");
      return { message: "Acesso atualizado no RE-HUMAN." };
    }

    if (action === "account.code") {
      const current = await getAccount(admin, unit, request.data.id);
      if (current.status !== "active") throw new BridgeFailure("Ative o acesso antes de emitir um código.", 409);
      if (current.email !== key) throw new BridgeFailure("O e-mail da conta mudou durante a operação.", 409);
      const code = await issuePasswordCode(admin, current.email);
      outcome = "unknown";
      await finish(admin, operationId, "succeeded", current.id);
      return { code, message: "Código de uso único emitido. Envie à pessoa para usar em Entrar → Usar código." };
    }

    const { data, error } = await admin.rpc("central_support_rh_find_email", { email_address: key })
      .maybeSingle<{ id: string; managed: boolean; has_profile: boolean }>();
    if (error) throw new BridgeFailure("Não foi possível confirmar o e-mail da conta.");
    if (data && (!data.managed || data.has_profile)) throw new BridgeFailure("Este e-mail já está vinculado a um acesso.", 409);
    if (data) {
      id = data.id;
    } else {
      const { data: created, error: authError } = await admin.auth.admin.createUser({
        email: key, password: randomBytes(32).toString("base64url"), email_confirm: true,
        app_metadata: { rh_central_created: true },
      });
      if (authError || !created.user) throw new BridgeFailure("Não foi possível confirmar a criação da conta.", 503, "unknown");
      id = created.user.id;
    }
    const code = request.data.status ? await issuePasswordCode(admin, key) : undefined;
    if (code) outcome = "unknown";
    await applyProfile(admin, request, id, outcome);
    return code
      ? { code, message: "Conta criada. Envie o código de uso único para a pessoa definir a senha em Entrar → Usar código." }
      : { message: "Conta criada com acesso desativado." };
  } catch (cause) {
    const failure = cause instanceof BridgeFailure ? cause : new BridgeFailure("Não foi possível confirmar a operação.", 503, outcome);
    await finish(admin, operationId, failure.outcome, id).catch(() => {});
    throw failure;
  }
}
