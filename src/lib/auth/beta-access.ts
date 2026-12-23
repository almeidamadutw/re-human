// The input must be an authenticated, server-to-server Hub introspection.
export function allowsSupportBeta(value: unknown, subject: string, now = Date.now()) {
  const identity = value as { user?: { isSupport?: unknown }; grant?: { app?: unknown; subject?: unknown }; expiresAt?: unknown } | null;
  return Boolean(subject && identity?.user?.isSupport === true &&
    identity.grant?.app === 're-human' && identity.grant.subject === subject &&
    typeof identity.expiresAt === 'string' && Date.parse(identity.expiresAt) > now);
}
