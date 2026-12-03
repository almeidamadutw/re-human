const internalAlias = /^([a-z]+(?:\.[a-z]+)?)@ceoclubhub$/i;
const emailAddress = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function getLoginEmail(value: FormDataEntryValue | null): string | null {
  if (typeof value !== "string") return null;

  const identifier = value.trim();
  const alias = internalAlias.exec(identifier);
  if (alias) {
    const localPart = alias[1].toLowerCase();
    return localPart.length <= 64 ? `${localPart}@ceoclubhub.invalid` : null;
  }

  return identifier.length <= 254 && emailAddress.test(identifier) ? identifier : null;
}
