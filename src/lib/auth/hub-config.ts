const defaultHub = "https://cc-one-hub.vercel.app";
const defaultReHuman = "https://re-human-liard.vercel.app";

export function hubUrl(path: string) {
  const origin = new URL(process.env.CEO_CLUB_HUB_URL || defaultHub);
  if (origin.protocol !== "https:" || origin.username || origin.password) {
    throw new Error("Origem do CEO Club Hub inválida.");
  }

  return new URL(path, origin.origin);
}

export function reHumanUrl(path: string) {
  const origin = new URL(process.env.CEO_CLUB_RE_HUMAN_ORIGIN || defaultReHuman);
  if (origin.protocol !== "https:" || origin.username || origin.password) throw new Error("Origem do RE-HUMAN inválida.");
  return new URL(path, origin.origin);
}
