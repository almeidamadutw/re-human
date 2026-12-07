const defaultHub = "https://cc-one-hub.vercel.app";

export function hubUrl(path: string) {
  const origin = new URL(process.env.CEO_CLUB_HUB_URL || defaultHub);
  if (origin.protocol !== "https:" || origin.username || origin.password) {
    throw new Error("Origem do CEO Club Hub inválida.");
  }

  return new URL(path, origin.origin);
}

export function reHumanUrl(path: string) {
  const productionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const value = process.env.CEO_CLUB_RE_HUMAN_ORIGIN || (productionHost && `https://${productionHost}`);
  if (!value) throw new Error("Origem do RE-HUMAN indisponível.");
  const origin = new URL(value);
  if (origin.protocol !== "https:" || origin.username || origin.password) throw new Error("Origem do RE-HUMAN inválida.");
  return new URL(path, origin.origin);
}
