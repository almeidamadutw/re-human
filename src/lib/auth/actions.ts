"use server";

import { redirect } from "next/navigation";
import { clearHubSession, getHubToken, isEmbeddedHubSession } from "./hub";
import { hubUrl } from "./hub-config";
import { revokeNativeHubSession } from "./hub-native";
import { getLoginEmail } from "./login-identifier";
import { getActiveProfile } from "./profile";
import { createAuthClient, isHubExclusive } from "./server";
import { clearSelectedRhUnit } from "./unit-preference";

export type SignInState = {
  error: string;
};

export async function signInAction(
  _previousState: SignInState,
  formData: FormData,
): Promise<SignInState> {
  if (await isHubExclusive()) redirect(hubUrl("/espaco/").href);

  const email = getLoginEmail(formData.get("email"));
  const password = formData.get("password");

  if (
    !email ||
    typeof password !== "string" ||
    password.length === 0 ||
    password.length > 1024
  ) {
    return { error: "Preencha seu usuário ou e-mail e sua senha para continuar." };
  }

  const client = await createAuthClient(true);

  if (!client) {
    return { error: "O acesso ao RE-HUMAN está indisponível no momento." };
  }

  const { data, error } = await client.auth.signInWithPassword({ email, password });
  const invalidSignIn = { error: "Não foi possível entrar. Confira seus dados ou fale com o RH." };

  if (error || !data.user || data.user.is_anonymous) {
    return invalidSignIn;
  }

  const profile = await getActiveProfile(client, data.user.id);

  if (!profile) {
    await client.auth.signOut({ scope: "local" });
    return invalidSignIn;
  }

  await clearSelectedRhUnit();
  await clearHubSession();
  redirect("/painel");
}

export async function signOutAction() {
  const hubToken = await getHubToken();
  const embedded = await isEmbeddedHubSession();
  const client = await createAuthClient(true);

  if (client) {
    if (hubToken) {
      const { data } = await client.auth.getClaims();
      if (data?.claims?.session_id) await revokeNativeHubSession(data.claims.session_id);
    }
    const { error } = await client.auth.signOut({ scope: "local" });

    if (error) {
      throw new Error("Não foi possível encerrar a sessão. Tente novamente.");
    }
  }

  await clearSelectedRhUnit(embedded);
  await clearHubSession(embedded);
  if (embedded) redirect("/acesso-hub/?voltar=1");
  redirect(hubToken || await isHubExclusive() ? hubUrl("/espaco/").href : "/entrar");
}
