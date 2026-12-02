"use server";

import { createClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { validEmail } from "@/lib/central-support/protocol";
import { getSupabaseConfig } from "./config";
import type { Database } from "./database";
import { getActiveProfile } from "./profile";

export async function redeemCode(_state: { error: string }, form: FormData) {
  const email = validEmail(form.get("email"));
  const rawCode = form.get("code");
  const code = typeof rawCode === "string" ? rawCode.trim() : "";
  const password = form.get("password");

  if (!email || !/^\d{6,10}$/.test(code)) return { error: "Confira o e-mail e o código de acesso." };
  if (typeof password !== "string" || password.length < 8 || password.length > 128 || password !== form.get("confirmation")) {
    return { error: "Use uma senha de 8 a 128 caracteres e confirme a mesma senha." };
  }

  const config = getSupabaseConfig();
  if (!config) return { error: "O acesso ao RE-HUMAN está indisponível no momento." };

  // The recovery session is used only for this password change.
  const client = createClient<Database>(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await client.auth.verifyOtp({ email, token: code, type: "recovery" });
  if (error || !data.user || !data.session || data.user.is_anonymous) {
    return { error: "Não foi possível validar o código. Confira os dados ou solicite outro ao suporte." };
  }

  const profile = await getActiveProfile(client, data.user.id);
  if (!profile) {
    await client.auth.signOut({ scope: "local" });
    return { error: "A conta está indisponível. Confira o acesso com o suporte." };
  }

  const { error: updateError } = await client.auth.updateUser({ password });
  const { error: signOutError } = await client.auth.signOut({ scope: "global" });
  if (updateError) return { error: "Não foi possível salvar a senha. Solicite um novo código ao suporte." };
  if (signOutError) return { error: "A senha foi salva. Se você tinha outra sessão aberta, informe o suporte para verificar o encerramento." };

  redirect("/entrar?senha=atualizada");
}
