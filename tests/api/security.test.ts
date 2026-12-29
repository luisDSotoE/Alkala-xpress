// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  isAllowedOwnerEmail,
  signSessionToken,
  verifySessionToken,
  checkRateLimit,
  resetRateLimitStoreForTests,
  safeErrorPayload,
  requireAuthenticatedSession,
} from '../../api/_lib/security';

const TEST_SECRET = 'super-secret-32-chars-minimum-key!!';

describe('API security helpers', () => {
  it('denies_email_outside_ALLOWED_OWNER_EMAILS_with_403', () => {
    const allowed = 'dueno@alkala.com, socio@alkala.com';
    expect(isAllowedOwnerEmail('dueno@alkala.com', allowed)).toBe(true);
    expect(isAllowedOwnerEmail('DUENO@ALKALA.COM', allowed)).toBe(true);
    expect(isAllowedOwnerEmail('intruso@gmail.com', allowed)).toBe(false);
    expect(isAllowedOwnerEmail('', allowed)).toBe(false);
  });

  it('blocks_after_5_failed_attempts_with_429', () => {
    resetRateLimitStoreForTests();
    const key = 'login:190.1.1.1';
    for (let i = 0; i < 5; i++) {
      expect(checkRateLimit(key, 5, 60_000).allowed).toBe(true);
    }
    const sixth = checkRateLimit(key, 5, 60_000);
    expect(sixth.allowed).toBe(false);
    if (!sixth.allowed) {
      expect(sixth.status).toBe(429);
    }
  });

  it('signs_and_verifies_httponly_session_jwt_with_jose', async () => {
    const token = await signSessionToken(
      { email: 'dueno@alkala.com', accessToken: 'goog-acc', refreshToken: 'goog-ref' },
      TEST_SECRET,
      3600
    );
    const verified = await verifySessionToken(token, TEST_SECRET);
    expect(verified?.email).toBe('dueno@alkala.com');
    expect(verified?.accessToken).toBe('goog-acc');

    const tampered = await verifySessionToken(`${token}x`, TEST_SECRET);
    expect(tampered).toBeNull();
  });

  it('rejects_unauthenticated_drive_sync_with_401', async () => {
    const auth = await requireAuthenticatedSession(undefined, TEST_SECRET, 'dueno@alkala.com');
    expect(auth.ok).toBe(false);
    if (!auth.ok) {
      expect(auth.status).toBe(401);
    }

    const forbiddenToken = await signSessionToken(
      { email: 'otro@gmail.com', accessToken: 'a' },
      TEST_SECRET,
      3600
    );
    const forbidden = await requireAuthenticatedSession(
      `alkala_session=${forbiddenToken}`,
      TEST_SECRET,
      'dueno@alkala.com'
    );
    expect(forbidden.ok).toBe(false);
    if (!forbidden.ok) {
      expect(forbidden.status).toBe(403);
    }
  });

  it('strips_stack_traces_in_safeErrorResponse', () => {
    const payload = safeErrorPayload(500, 'Error interno al procesar la solicitud.');
    expect(payload).toEqual({ error: 'Error interno al procesar la solicitud.' });
    expect(JSON.stringify(payload)).not.toContain('Error:');
    expect(JSON.stringify(payload)).not.toContain('stack');
  });
});
