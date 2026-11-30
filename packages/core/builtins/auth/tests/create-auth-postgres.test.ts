import { describe, expect, test } from 'bun:test';

import {
  createAuth,
  isPostgresUrl,
} from '@agentos/core/builtins/auth/api/lib/create-auth';
import type { AuthEmailMessage } from '@agentos/core/builtins/auth/api/lib/email-verification';
import { handleAuthRequest } from '@agentos/core/builtins/auth/api/lib/handle-request';
import { createTestDatabase } from '@agentos/core/builtins/db-store/tests/pg-test-db';
import { memoryOrgJoinHitl } from './org-join-hitl-memory';

describe('isPostgresUrl', () => {
  test('detects postgres and postgresql schemes', () => {
    expect(isPostgresUrl('postgres://user:pass@localhost:5432/db')).toBe(true);
    expect(isPostgresUrl('postgresql://localhost/db')).toBe(true);
    expect(isPostgresUrl('/tmp/auth.sqlite')).toBe(false);
    expect(isPostgresUrl(':memory:')).toBe(false);
    expect(isPostgresUrl('file:/tmp/auth.sqlite')).toBe(false);
  });
});

describe('createAuth postgres backend', () => {
  test('rejects missing or non-Postgres URLs', async () => {
    await expect(
      createAuth({
        env: {},
        secret: 'test-secret-at-least-32-characters-long!!',
      }),
    ).rejects.toThrow(/AGENT_OS_EXT_AUTH_DB/);

    await expect(
      createAuth({
        databaseUrl: '/tmp/auth.sqlite',
        secret: 'test-secret-at-least-32-characters-long!!',
      }),
    ).rejects.toThrow(/AGENT_OS_EXT_AUTH_DB/);
  });

  test(
    'boots, signs up, and checks permissions on Postgres',
    async () => {
      const testDb = await createTestDatabase('auth_pg');
      const sent: AuthEmailMessage[] = [];
      const ctx = await createAuth({
        databaseUrl: testDb.url,
        baseURL: 'http://127.0.0.1:6110',
        appOrigin: 'http://localhost:5173',
        secret: 'test-secret-at-least-32-characters-long!!',
        seedDemoUsers: false,
        orgJoinHitl: memoryOrgJoinHitl(),
        sendEmail: async (message) => {
          sent.push(message);
        },
      });
      expect(ctx.dialect).toBe('postgres');

      try {
        const health = await handleAuthRequest(
          ctx,
          new Request('http://127.0.0.1:6110/health'),
        );
        expect(health.status).toBe(200);
        expect(await health.json()).toEqual({ ok: true });

        const email = `pg-auth-${Date.now()}@example.com`;
        const signUp = await handleAuthRequest(
          ctx,
          new Request('http://127.0.0.1:6110/sign-up', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              email,
              password: 'password123',
              name: 'Postgres User',
            }),
          }),
        );
        expect(signUp.status).toBe(200);
        expect(await signUp.json()).toEqual({
          verificationRequired: true,
          email,
        });

        const mail = sent.find((m) => m.to === email);
        const link = mail?.body.match(/https?:\/\/\S+/)?.[0];
        expect(link).toBeTruthy();
        const verify = await handleAuthRequest(
          ctx,
          new Request(
            `http://127.0.0.1:6110/verify-email${new URL(link!).search}`,
          ),
        );
        expect(verify.status).toBe(302);
        const cookies =
          typeof verify.headers.getSetCookie === 'function'
            ? verify.headers.getSetCookie()
            : [];
        const cookie = cookies.map((c) => c.split(';')[0]).join('; ');

        const session = await handleAuthRequest(
          ctx,
          new Request('http://127.0.0.1:6110/session', {
            headers: { cookie },
          }),
        );
        expect(session.status).toBe(200);

        const check = await handleAuthRequest(
          ctx,
          new Request('http://127.0.0.1:6110/permissions/check', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              cookie,
            },
            body: JSON.stringify({ permission: 'auth.session.read' }),
          }),
        );
        expect(check.status).toBe(200);
        expect(await check.json()).toEqual({
          allowed: true,
          permission: 'auth.session.read',
        });
      } finally {
        await ctx.close();
        await testDb.drop();
      }
    },
    { timeout: 60_000 },
  );
});
