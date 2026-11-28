"use server";

import { redirect } from "next/navigation";
import { getActiveProfile } from "./profile";
import { createAuthClient } from "./server";

export type SignInState = {
  error: string;
};

export async function signInAction(
  _previousState: SignInState,
  formData: FormData,
): Promise<SignInState> {
  const rawEmail = formData.get("email");
  const password = formData.get("password");
  const email = typeof rawEmail === "string" ? rawEmail.trim() : "";

  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    typeof password !== "string" ||
    password.length === 0 ||
    password.length > 1024
  ) {
    return { error: "Preencha seu e-mail e sua senha para continuar." };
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

  redirect("/painel");
}

export async function signOutAction() {
  const client = await createAuthClient(true);

  if (client) {
    const { error } = await client.auth.signOut({ scope: "local" });

    if (error) {
      throw new Error("Não foi possível encerrar a sessão. Tente novamente.");
    }
  }

  redirect("/entrar");
}
