"use server";

import {cookies} from "next/headers";
import {cookieOptions, hubOrigin, sessionCookie} from "./hubServer";
import { redirect } from "next/navigation";
import { getLoginEmail } from "./login-identifier";
import { getActiveProfile } from "./profile";
import { createAuthClient } from "./server";
import { clearSelectedRhUnit } from "./unit-preference";

export type SignInState = {
  error: string;
};

export async function signInAction(
  _previousState: SignInState,
  formData: FormData,
): Promise<SignInState> {
  if (hubOrigin()) redirect("/api/hub/start");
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
  redirect("/painel");
}

export async function signOutAction() {
  const origin = hubOrigin();
  if (origin) {
    (await cookies()).set(sessionCookie("re-human"), "", {...cookieOptions,maxAge:0});
    await clearSelectedRhUnit();
    redirect(origin + "/acesso/?sair=1");
  }
  const client = await createAuthClient(true);

  if (client) {
    const { error } = await client.auth.signOut({ scope: "local" });

    if (error) {
      throw new Error("Não foi possível encerrar a sessão. Tente novamente.");
    }
  }

  await clearSelectedRhUnit();
  redirect("/entrar");
}
