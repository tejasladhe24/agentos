import { afterAll, describe, expect, test } from 'bun:test';

import {
  DEMO_ADMIN,
  DEMO_VIEWER,
} from '@agentos/core/builtins/auth/api/lib/constants';
import { createAuth } from '@agentos/core/builtins/auth/api/lib/create-auth';
import { handleAuthRequest } from '@agentos/core/builtins/auth/api/lib/handle-request';
import { ORG_ROLE_ORG_ADMIN } from '@agentos/core/builtins/auth/api/lib/org-roles';
import {
  addOrgMember,
  createOrganization,
  setOrgMemberRole,
} from '@agentos/core/builtins/auth/api/lib/org-store';
import {
  createTestDatabase,
  type TestDatabase,
} from '@agentos/core/builtins/db-store/tests/pg-test-db';
import { memoryOrgJoinHitl } from './org-join-hitl-memory';

function cookieHeaderFrom(response: Response): string {
  const cookies =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [];
  return cookies.map((c) => c.split(';')[0]).join('; ');
}

/** Merge Set-Cookie into an existing cookie jar (session token stays). */
function mergeCookies(existing: string, response: Response): string {
  const jar = new Map<string, string>();
  for (const part of existing.split(';')) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf('=');
    if (eq > 0) jar.set(trimmed.slice(0, eq), trimmed.slice(eq + 1));
  }
  const set =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [];
  for (const cookie of set) {
    const [pair = '', ...attrs] = cookie.split(';');
    const eq = pair.indexOf('=');
    if (eq < 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    const expired = attrs.some((a) => /^\s*max-age\s*=\s*0*\s*$/i.test(a));
    if (!value || expired) jar.delete(name);
    else jar.set(name, value);
  }
  return [...jar].map(([n, v]) => `${n}=${v}`).join('; ');
}

async function signIn(
  ctx: Awaited<ReturnType<typeof createAuth>>,
  email: string,
  password: string,
): Promise<{ cookie: string; userId: string }> {
  const res = await handleAuthRequest(
    ctx,
    new Request('http://127.0.0.1:6110/sign-in', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }),
  );
  expect(res.status).toBe(200);
  const body = (await res.json()) as { user: { id: string } };
  return { cookie: cookieHeaderFrom(res), userId: body.user.id };
}

describe('user impersonation (ticket 160)', () => {
  let testDb: TestDatabase;
  let ctx: Awaited<ReturnType<typeof createAuth>>;
  let adminCookie: string;
  let adminUserId: string;
  let memberCookie: string;
  let memberUserId: string;

  test('boots auth', async () => {
    testDb = await createTestDatabase('auth_impersonation');
    ctx = await createAuth({
      databaseUrl: testDb.url,
      baseURL: 'http://127.0.0.1:6110',
      appOrigin: 'http://localhost:5173',
      secret: 'test-secret-at-least-32-characters-long!!',
      orgJoinHitl: memoryOrgJoinHitl(),
    });

    const admin = await signIn(ctx, DEMO_ADMIN.email, DEMO_ADMIN.password);
    adminCookie = admin.cookie;
    adminUserId = admin.userId;

    const member = await signIn(ctx, DEMO_VIEWER.email, DEMO_VIEWER.password);
    memberCookie = member.cookie;
    memberUserId = member.userId;
  });

  test('system_admin impersonates org_member; nested start rejected; stop restores', async () => {
    const start = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/impersonation/start', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: adminCookie,
        },
        body: JSON.stringify({ userId: memberUserId }),
      }),
    );
    expect(start.status).toBe(200);
    adminCookie = mergeCookies(adminCookie, start);
    const body = (await start.json()) as {
      user: { id: string; email: string };
      impersonating: boolean;
      actorUserId: string;
      actor: { id: string };
      isSystemAdmin?: boolean;
      roles: string[];
    };
    expect(body.impersonating).toBe(true);
    expect(body.user.id).toBe(memberUserId);
    expect(body.actorUserId).toBe(adminUserId);
    expect(body.actor.id).toBe(adminUserId);
    expect(body.isSystemAdmin).toBe(false);
    expect(body.roles).not.toContain('system_admin');

    const nested = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/impersonation/start', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: adminCookie,
        },
        body: JSON.stringify({ userId: adminUserId }),
      }),
    );
    expect(nested.status).toBe(409);

    const stop = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/impersonation/stop', {
        method: 'POST',
        headers: { cookie: adminCookie },
      }),
    );
    expect(stop.status).toBe(200);
    adminCookie = mergeCookies(adminCookie, stop);
    const stopped = (await stop.json()) as {
      user: { id: string };
      impersonating: boolean;
      isSystemAdmin?: boolean;
    };
    expect(stopped.user.id).toBe(adminUserId);
    expect(stopped.impersonating).toBe(false);
    expect(stopped.isSystemAdmin).toBe(true);
  });

  test('cannot impersonate yourself', async () => {
    const res = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/impersonation/start', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: adminCookie,
        },
        body: JSON.stringify({ userId: adminUserId }),
      }),
    );
    expect(res.status).toBe(400);
  });

  test('org_member cannot start impersonation', async () => {
    const res = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/impersonation/start', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: memberCookie,
        },
        body: JSON.stringify({ userId: adminUserId }),
      }),
    );
    expect(res.status).toBe(403);
  });

  test('org_admin can impersonate same-org org_member; peer org_admin denied', async () => {
    // Sign up a plain user (not system_admin) to be the impersonation target.
    const signUp = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/sign-up', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'impersonate-target@example.com',
          password: 'password-at-least-8',
          name: 'Target Member',
        }),
      }),
    );
    expect(signUp.status).toBe(200);
    // Mark verified via DB so they can sign in.
    await ctx.db.client.query(
      `UPDATE "user" SET "emailVerified" = true WHERE email = $1`,
      ['impersonate-target@example.com'],
    );
    const target = await signIn(
      ctx,
      'impersonate-target@example.com',
      'password-at-least-8',
    );

    const org = await createOrganization(ctx.db, {
      name: 'Impersonation Org',
      creatorUserId: memberUserId,
    });
    await addOrgMember(ctx.db, org.id, target.userId, 'org_member');

    let cookie = (await signIn(ctx, DEMO_VIEWER.email, DEMO_VIEWER.password))
      .cookie;
    const switched = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/orgs/switch', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie,
        },
        body: JSON.stringify({ orgId: org.id }),
      }),
    );
    expect(switched.status).toBe(200);
    cookie = mergeCookies(cookie, switched);

    const ok = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/impersonation/start', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie,
        },
        body: JSON.stringify({ userId: target.userId }),
      }),
    );
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { user: { id: string } }).user.id).toBe(
      target.userId,
    );
    cookie = mergeCookies(cookie, ok);

    const stopped = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/impersonation/stop', {
        method: 'POST',
        headers: { cookie },
      }),
    );
    expect(stopped.status).toBe(200);
    cookie = mergeCookies(cookie, stopped);

    // Promote target to org_admin → peer denial.
    await setOrgMemberRole(ctx.db, org.id, target.userId, ORG_ROLE_ORG_ADMIN);
    const peer = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/impersonation/start', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie,
        },
        body: JSON.stringify({ userId: target.userId }),
      }),
    );
    expect(peer.status).toBe(403);
  });

  afterAll(async () => {
    await ctx?.close();
    await testDb?.drop();
  });
});
