import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import {
  EmailNotVerifiedError,
  fetchInvitePreview,
  resendVerificationEmail,
  signInWithEmail,
  signUpWithEmail,
  startImpersonation,
  stopImpersonation,
} from '@agentos/core/shell/lib';

type Call = { url: string; body: unknown };

const realFetch = globalThis.fetch;
let calls: Call[] = [];

/** Serve one canned JSON response per call and record what was posted. */
function mockFetch(status: number, payload: unknown) {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: String(input),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    return new Response(JSON.stringify(payload), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
}

describe('auth client (email verification)', () => {
  beforeEach(() => {
    calls = [];
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  test('signInWithEmail maps EMAIL_NOT_VERIFIED to EmailNotVerifiedError', async () => {
    mockFetch(403, {
      error: 'email not verified',
      code: 'EMAIL_NOT_VERIFIED',
    });

    const err = await signInWithEmail('new@example.com', 'password123').catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(EmailNotVerifiedError);
    expect((err as EmailNotVerifiedError).email).toBe('new@example.com');
    expect(calls[0]?.url).toBe('/api/ext/auth/sign-in');
  });

  test('signInWithEmail keeps other failures as plain errors', async () => {
    mockFetch(401, { error: 'invalid email or password' });

    const err = await signInWithEmail('a@example.com', 'wrong').catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(EmailNotVerifiedError);
    expect((err as Error).message).toBe('invalid email or password');
  });

  test('signUpWithEmail reports verificationRequired without a session', async () => {
    mockFetch(200, { verificationRequired: true, email: 'new@example.com' });

    const result = await signUpWithEmail({
      email: 'new@example.com',
      password: 'password123',
    });
    expect(result).toEqual({
      verificationRequired: true,
      email: 'new@example.com',
    });
  });

  test('signUpWithEmail returns the session when no verification is needed', async () => {
    mockFetch(200, {
      user: { id: 'u1', email: 'ok@example.com', name: 'Ok' },
      roles: ['viewer'],
      orgId: null,
      orgs: [],
    });

    const result = await signUpWithEmail({
      email: 'ok@example.com',
      password: 'password123',
    });
    expect(result.verificationRequired).toBe(false);
    if (!result.verificationRequired) {
      expect(result.session.user.email).toBe('ok@example.com');
      expect(result.session.roles).toEqual(['viewer']);
    }
  });

  test('resendVerificationEmail posts the address to the auth builtin', async () => {
    mockFetch(200, { ok: true });

    await resendVerificationEmail('new@example.com');
    expect(calls).toEqual([
      {
        url: '/api/ext/auth/send-verification-email',
        body: { email: 'new@example.com' },
      },
    ]);
  });

  test('resendVerificationEmail surfaces server errors', async () => {
    mockFetch(400, { error: 'email required' });

    const err = await resendVerificationEmail('').catch((e: unknown) => e);
    expect((err as Error).message).toBe('email required');
  });

  test('fetchInvitePreview reads the public invite and maps 404 to null', async () => {
    mockFetch(200, { email: 'a@b.co', orgName: 'Acme', role: 'viewer' });
    expect(await fetchInvitePreview('inv 1')).toEqual({
      email: 'a@b.co',
      orgName: 'Acme',
      role: 'viewer',
    });
    expect(calls[0]?.url).toBe('/api/ext/auth/invites/inv%201');

    mockFetch(404, { error: 'invite not found' });
    expect(await fetchInvitePreview('gone')).toBeNull();
  });

  test('startImpersonation and stopImpersonation hit auth routes', async () => {
    mockFetch(200, {
      user: { id: 'u2', email: 'target@example.com', name: 'Target' },
      roles: ['org_member'],
      orgId: 'org-1',
      orgs: [{ id: 'org-1', name: 'Acme', role: 'org_member' }],
      impersonating: true,
      actorUserId: 'u1',
      actor: { id: 'u1', email: 'admin@example.com', name: 'Admin' },
    });
    const started = await startImpersonation('u2');
    expect(started.impersonating).toBe(true);
    expect(started.actorUserId).toBe('u1');
    expect(calls.at(-1)).toEqual({
      url: '/api/ext/auth/impersonation/start',
      body: { userId: 'u2' },
    });

    calls = [];
    mockFetch(200, {
      user: { id: 'u1', email: 'admin@example.com', name: 'Admin' },
      roles: ['system_admin'],
      orgId: 'org-1',
      orgs: [],
      impersonating: false,
      actorUserId: null,
      actor: null,
    });
    const stopped = await stopImpersonation();
    expect(stopped.impersonating).toBe(false);
    expect(calls[0]?.url).toBe('/api/ext/auth/impersonation/stop');
  });
});
