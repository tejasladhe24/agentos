import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { Pool } from 'pg';

import { DEMO_ADMIN } from '@agentos/core/builtins/auth/api/lib/constants';
import { createAuth } from '@agentos/core/builtins/auth/api/lib/create-auth';
import {
  type AuthEmailMessage,
  backfillEmailVerification,
  buildPasswordResetUrl,
  buildVerificationUrl,
  renderPasswordResetEmail,
  renderVerificationEmail,
} from '@agentos/core/builtins/auth/api/lib/email-verification';
import { handleAuthRequest } from '@agentos/core/builtins/auth/api/lib/handle-request';
import { verifyWithoutSessionRedirect } from '@agentos/core/builtins/auth/api/lib/routes';
import {
  createTestDatabase,
  type TestDatabase,
} from '@agentos/core/builtins/db-store/tests/pg-test-db';

const BASE = 'http://127.0.0.1:6110';
const APP = 'http://localhost:5173';

function cookieHeaderFrom(response: Response): string {
  const cookies =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [];
  return cookies.map((c) => c.split(';')[0]).join('; ');
}

/** Pull the token out of the most recent verification mail sent to `email`. */
function verificationUrlFor(sent: AuthEmailMessage[], email: string): URL {
  const message = [...sent].reverse().find((m) => m.to === email);
  if (!message) throw new Error(`no verification email for ${email}`);
  const match = message.body.match(/https?:\/\/\S+/);
  if (!match) throw new Error('verification email has no link');
  return new URL(match[0]);
}

describe('email verification (email/password sign-up)', () => {
  let testDb: TestDatabase;
  const sent: AuthEmailMessage[] = [];
  let ctx: Awaited<ReturnType<typeof createAuth>>;

  const post = (path: string, body: unknown) =>
    handleAuthRequest(
      ctx,
      new Request(`${BASE}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );

  const get = (path: string) =>
    handleAuthRequest(ctx, new Request(`${BASE}${path}`));

  beforeAll(async () => {
    testDb = await createTestDatabase('auth_verify');
    ctx = await createAuth({
      databaseUrl: testDb.url,
      baseURL: BASE,
      appOrigin: APP,
      secret: 'test-secret-at-least-32-characters-long!!',
      sendEmail: async (message) => {
        sent.push(message);
      },
    });
  });

  afterAll(async () => {
    await ctx?.close();
    await testDb?.drop();
  });

  test('sign-up creates an unverified account, mails one link, and returns no session', async () => {
    const email = `verify-${Date.now()}@example.com`;
    const res = await post('/sign-up', {
      email,
      password: 'password123',
      name: 'Verify Me',
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ verificationRequired: true, email });
    expect(cookieHeaderFrom(res)).toBe('');

    const mails = sent.filter((m) => m.to === email);
    expect(mails).toHaveLength(1);
    const url = verificationUrlFor(sent, email);
    expect(url.origin).toBe(APP);
    expect(url.pathname).toBe('/api/ext/auth/verify-email');
    expect(url.searchParams.get('token')).toBeTruthy();
    expect(url.searchParams.get('callbackURL')).toBe(`${APP}/`);
  });

  test('sign-in is refused with EMAIL_NOT_VERIFIED until the link is used', async () => {
    const email = `blocked-${Date.now()}@example.com`;
    await post('/sign-up', { email, password: 'password123', name: 'Blocked' });

    const res = await post('/sign-in', { email, password: 'password123' });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: 'email not verified',
      code: 'EMAIL_NOT_VERIFIED',
    });
    expect(cookieHeaderFrom(res)).toBe('');
  });

  test('following the verification link verifies the account and signs the browser in', async () => {
    const email = `link-${Date.now()}@example.com`;
    await post('/sign-up', { email, password: 'password123', name: 'Link' });

    const url = verificationUrlFor(sent, email);
    const verify = await get(`/verify-email${url.search}`);

    expect(verify.status).toBe(302);
    expect(verify.headers.get('location')).toBe(`${APP}/`);
    expect(cookieHeaderFrom(verify).length).toBeGreaterThan(0);

    const signIn = await post('/sign-in', { email, password: 'password123' });
    expect(signIn.status).toBe(200);
    const body = (await signIn.json()) as { user: { email: string } };
    expect(body.user.email).toBe(email);
  });

  test('an invalid or reused token leaves the account unverified', async () => {
    const email = `bad-token-${Date.now()}@example.com`;
    await post('/sign-up', { email, password: 'password123', name: 'Bad' });

    const bogus = await get(
      `/verify-email?token=not-a-real-token&callbackURL=${encodeURIComponent(`${APP}/`)}`,
    );
    expect(bogus.status).toBe(302);
    expect(bogus.headers.get('location')).toBe(`${APP}/login?verify=invalid`);
    expect(cookieHeaderFrom(bogus)).toBe('');

    const signIn = await post('/sign-in', { email, password: 'password123' });
    expect(signIn.status).toBe(403);
  });

  test('reusing a link for an already-verified account lands on login with a reason', async () => {
    const email = `reuse-${Date.now()}@example.com`;
    await post('/sign-up', { email, password: 'password123', name: 'Reuse' });
    const url = verificationUrlFor(sent, email);

    const first = await get(`/verify-email${url.search}`);
    expect(first.headers.get('location')).toBe(`${APP}/`);
    expect(cookieHeaderFrom(first).length).toBeGreaterThan(0);

    const again = await get(`/verify-email${url.search}`);
    expect(again.status).toBe(302);
    expect(again.headers.get('location')).toBe(`${APP}/login?verify=already`);
    expect(cookieHeaderFrom(again)).toBe('');
  });

  test('demo seeding does not mail the seeded addresses', () => {
    expect(sent.some((m) => m.to === DEMO_ADMIN.email)).toBe(false);
  });

  test('forgot-password mails the reset link through the same sender', async () => {
    const email = `reset-${Date.now()}@example.com`;
    await post('/sign-up', { email, password: 'password123', name: 'Reset' });
    await get(`/verify-email${verificationUrlFor(sent, email).search}`);
    const before = sent.length;

    const res = await post('/forgot-password', { email });
    expect(res.status).toBe(200);

    // Better Auth may run the send after responding; give it a tick.
    await Bun.sleep(25);
    const mails = sent.slice(before).filter((m) => m.to === email);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.subject).toContain('Reset');
    const link = new URL(mails[0]!.body.match(/https?:\/\/\S+/)![0]);
    expect(link.origin).toBe(APP);
    expect(link.pathname).toBe('/reset-password');
    expect(link.searchParams.get('token')).toBeTruthy();

    const unknown = `nobody-reset-${Date.now()}@example.com`;
    const none = await post('/forgot-password', { email: unknown });
    expect(none.status).toBe(200);
    await Bun.sleep(25);
    expect(sent.some((m) => m.to === unknown)).toBe(false);
  });

  test('resend mails unverified accounts and stays silent for unknown addresses', async () => {
    const email = `resend-${Date.now()}@example.com`;
    await post('/sign-up', { email, password: 'password123', name: 'Resend' });
    const before = sent.filter((m) => m.to === email).length;

    const known = await post('/send-verification-email', { email });
    expect(known.status).toBe(200);
    expect(await known.json()).toEqual({ ok: true });
    expect(sent.filter((m) => m.to === email).length).toBe(before + 1);

    const unknown = `nobody-${Date.now()}@example.com`;
    const missing = await post('/send-verification-email', { email: unknown });
    expect(missing.status).toBe(200);
    expect(await missing.json()).toEqual({ ok: true });
    expect(sent.some((m) => m.to === unknown)).toBe(false);
  });

  test('resend requires an email', async () => {
    const res = await post('/send-verification-email', {});
    expect(res.status).toBe(400);
  });

  test('seeded demo accounts are verified and can sign in', async () => {
    const res = await post('/sign-in', {
      email: DEMO_ADMIN.email,
      password: DEMO_ADMIN.password,
    });
    expect(res.status).toBe(200);
  });
});

describe('verifyWithoutSessionRedirect', () => {
  const redirect = (location: string, status = 302) =>
    new Response(null, { status, headers: { location } });

  test.each([
    [`${APP}/`, `${APP}/login?verify=already`],
    [`${APP}/?error=TOKEN_EXPIRED`, `${APP}/login?verify=expired`],
    [`${APP}/?error=INVALID_TOKEN`, `${APP}/login?verify=invalid`],
    [`${APP}/?error=USER_NOT_FOUND`, `${APP}/login?verify=invalid`],
    ['/?error=token_expired', '/login?verify=expired'],
  ])('%s → %s', (from, to) => {
    expect(
      verifyWithoutSessionRedirect(redirect(from)).headers.get('location'),
    ).toBe(to);
  });

  test('keeps the status and non-redirect responses untouched', () => {
    expect(verifyWithoutSessionRedirect(redirect(`${APP}/`, 307)).status).toBe(
      307,
    );
    const json = new Response('{"error":"x"}', { status: 400 });
    expect(verifyWithoutSessionRedirect(json)).toBe(json);
  });
});

describe('verification link and email helpers', () => {
  test('buildVerificationUrl routes through the Shell origin and strips trailing slashes', () => {
    const url = new URL(
      buildVerificationUrl('https://app.example.com//', 'abc'),
    );
    expect(url.origin).toBe('https://app.example.com');
    expect(url.pathname).toBe('/api/ext/auth/verify-email');
    expect(url.searchParams.get('token')).toBe('abc');
    expect(url.searchParams.get('callbackURL')).toBe(
      'https://app.example.com/',
    );
  });

  test('renderPasswordResetEmail puts the link in the body', () => {
    const message = renderPasswordResetEmail({
      to: 'a@example.com',
      url: buildPasswordResetUrl('https://app.example.com/', 'a b'),
      appName: 'Acme',
    });
    expect(message.subject).toBe('Reset your Acme password');
    expect(message.body).toContain(
      'https://app.example.com/reset-password?token=a%20b',
    );
  });

  test('renderVerificationEmail puts the link in the body', () => {
    const message = renderVerificationEmail({
      to: 'a@example.com',
      url: 'https://app.example.com/verify',
      appName: 'Acme',
    });
    expect(message.to).toBe('a@example.com');
    expect(message.subject).toContain('Acme');
    expect(message.body).toContain('https://app.example.com/verify');
  });
});

describe('email verification backfill', () => {
  test('marks pre-existing accounts verified once; later unverified accounts stay unverified', async () => {
    const testDb = await createTestDatabase('auth_backfill');
    const client = new Pool({ connectionString: testDb.url, max: 2 });
    try {
      await client.query(`
        CREATE TABLE "user" (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL,
          "emailVerified" BOOLEAN NOT NULL DEFAULT false
        );
        INSERT INTO "user" (id, email, "emailVerified") VALUES
          ('u1', 'old-1@example.com', false),
          ('u2', 'old-2@example.com', false);
      `);
      const db = { dialect: 'postgres' as const, client };

      expect(await backfillEmailVerification(db)).toBe(true);
      const verified = await client.query<{ n: string }>(
        `SELECT COUNT(*) AS n FROM "user" WHERE "emailVerified" = true`,
      );
      expect(Number(verified.rows[0]?.n)).toBe(2);

      await client.query(
        `INSERT INTO "user" (id, email, "emailVerified") VALUES ($1, $2, false)`,
        ['u3', 'new@example.com'],
      );

      expect(await backfillEmailVerification(db)).toBe(false);
      const stillNew = await client.query<{ emailVerified: boolean }>(
        `SELECT "emailVerified" FROM "user" WHERE id = 'u3'`,
      );
      expect(stillNew.rows[0]?.emailVerified).toBe(false);
    } finally {
      await client.end();
      await testDb.drop();
    }
  });
});

describe('email delivery not configured (production stand-in)', () => {
  let testDb: TestDatabase;
  const sent: AuthEmailMessage[] = [];
  let ctx: Awaited<ReturnType<typeof createAuth>>;

  const post = (path: string, body: unknown) =>
    handleAuthRequest(
      ctx,
      new Request(`${BASE}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );

  beforeAll(async () => {
    testDb = await createTestDatabase('auth_no_email');
    ctx = await createAuth({
      databaseUrl: testDb.url,
      baseURL: BASE,
      appOrigin: APP,
      secret: 'test-secret-at-least-32-characters-long!!',
      emailConfigured: false,
      sendEmail: async (message) => {
        sent.push(message);
      },
    });
  });

  afterAll(async () => {
    await ctx?.close();
    await testDb?.drop();
  });

  test('sign-up is refused with 503 and creates no account', async () => {
    const email = `no-mail-${Date.now()}@example.com`;
    const res = await post('/sign-up', {
      email,
      password: 'password123',
      name: 'No Mail',
    });

    expect(res.status).toBe(503);
    const body = (await res.json()) as { code: string; error: string };
    expect(body.code).toBe('EMAIL_DELIVERY_UNAVAILABLE');
    expect(body.error).toContain('AGENT_OS_EXT_NOTIFICATIONS_EMAIL_PROVIDER');

    const rows = await ctx.db.client.query(
      `SELECT id FROM "user" WHERE email = $1`,
      [email],
    );
    expect(rows.rowCount).toBe(0);
    expect(sent.filter((m) => m.to === email)).toHaveLength(0);
  });

  test('resend verification and forgot password are refused with 503', async () => {
    const resend = await post('/send-verification-email', {
      email: 'anyone@example.com',
    });
    expect(resend.status).toBe(503);

    const forgot = await post('/forgot-password', {
      email: 'anyone@example.com',
    });
    expect(forgot.status).toBe(503);
    expect(((await forgot.json()) as { code: string }).code).toBe(
      'EMAIL_DELIVERY_UNAVAILABLE',
    );
  });
});
