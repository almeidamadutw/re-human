import assert from 'node:assert/strict';
import test from 'node:test';
import { allowsSupportBeta } from '../src/lib/auth/beta-access.ts';

test('a beta depende de suporte ativo no Hub e do mesmo perfil e aplicativo', () => {
  const profile = 'subject';
  const token = { user: { isSupport: true }, grant: { subject: profile, app: 're-human' }, expiresAt: '2026-02-01T00:00:00Z' };
  const now = Date.parse('2026-01-01T00:00:00Z');
  assert.equal(allowsSupportBeta(token, profile, now), true);
  assert.equal(allowsSupportBeta(token, 'other', now), false);
  assert.equal(allowsSupportBeta(token, profile, Date.parse(token.expiresAt)), false);
  for (const spoof of [null, { beta: true }, { ...token, user: { isSupport: 'true' } },
    { ...token, grant: { subject: profile, app: 'mentoria' } }, { ...token, user: { role: 'suporte' } }]) {
    assert.equal(allowsSupportBeta(spoof, profile, now), false);
  }
});
