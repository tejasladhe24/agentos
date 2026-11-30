import { afterAll, describe, expect, test } from 'bun:test';

import {
  DEMO_ADMIN,
  DEMO_VIEWER,
  PERMISSION_FILES_WRITE,
  PERMISSION_SECRETS_WRITE,
} from '@agentos/core/builtins/auth/api/lib/constants';
import { createAuth } from '@agentos/core/builtins/auth/api/lib/create-auth';
import type { AuthEmailMessage } from '@agentos/core/builtins/auth/api/lib/email-verification';
import { handleAuthRequest } from '@agentos/core/builtins/auth/api/lib/handle-request';
import { parseSsoPermissionGroupIds } from '@agentos/core/builtins/auth/api/lib/permission-groups-store';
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

async function signIn(
  ctx: Awaited<ReturnType<typeof createAuth>>,
  email: string,
  password: string,
): Promise<string> {
  const res = await handleAuthRequest(
    ctx,
    new Request('http://127.0.0.1:6110/sign-in', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }),
  );
  expect(res.status).toBe(200);
  return cookieHeaderFrom(res);
}

async function checkPermission(
  ctx: Awaited<ReturnType<typeof createAuth>>,
  cookie: string,
  permission: string,
): Promise<boolean> {
  const res = await handleAuthRequest(
    ctx,
    new Request('http://127.0.0.1:6110/permissions/check', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie,
      },
      body: JSON.stringify({ permission }),
    }),
  );
  expect(res.status).toBe(200);
  const body = (await res.json()) as { allowed: boolean };
  return body.allowed;
}

describe('permission groups', () => {
  let testDb: TestDatabase;
  let ctx: Awaited<ReturnType<typeof createAuth>>;
  const sentEmails: AuthEmailMessage[] = [];
  let adminCookie: string;
  let memberCookie: string;
  let memberUserId: string;
  let filesGroupId: string;

  test('boots auth with permission group schema', async () => {
    testDb = await createTestDatabase('auth_permission_groups');
    ctx = await createAuth({
      databaseUrl: testDb.url,
      baseURL: 'http://127.0.0.1:6110',
      appOrigin: 'http://localhost:5173',
      secret: 'test-secret-at-least-32-characters-long!!',
      orgJoinHitl: memoryOrgJoinHitl(),
      sendEmail: async (message) => {
        sentEmails.push(message);
      },
    });
    adminCookie = await signIn(ctx, DEMO_ADMIN.email, DEMO_ADMIN.password);
    memberCookie = await signIn(ctx, DEMO_VIEWER.email, DEMO_VIEWER.password);

    const membersRes = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/orgs/members', {
        headers: { cookie: adminCookie },
      }),
    );
    expect(membersRes.status).toBe(200);
    const membersBody = (await membersRes.json()) as {
      members: Array<{ userId: string; email: string }>;
    };
    memberUserId = membersBody.members.find(
      (m) => m.email === DEMO_VIEWER.email,
    )!.userId;
  });

  test('org_member lacks files.write until a group is assigned', async () => {
    expect(
      await checkPermission(ctx, memberCookie, PERMISSION_FILES_WRITE),
    ).toBe(false);

    const create = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/permission-groups', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: adminCookie,
        },
        body: JSON.stringify({
          name: 'File editors',
          description: 'Can write files',
          permissions: [PERMISSION_FILES_WRITE],
        }),
      }),
    );
    expect(create.status).toBe(201);
    const created = (await create.json()) as {
      group: { id: string; permissions: string[] };
    };
    filesGroupId = created.group.id;
    expect(created.group.permissions).toEqual([PERMISSION_FILES_WRITE]);

    const assign = await handleAuthRequest(
      ctx,
      new Request(
        `http://127.0.0.1:6110/permission-groups/${encodeURIComponent(filesGroupId)}/members`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            cookie: adminCookie,
          },
          body: JSON.stringify({ userId: memberUserId }),
        },
      ),
    );
    expect(assign.status).toBe(200);

    expect(
      await checkPermission(ctx, memberCookie, PERMISSION_FILES_WRITE),
    ).toBe(true);

    const effective = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/permissions/effective', {
        headers: { cookie: memberCookie },
      }),
    );
    expect(effective.status).toBe(200);
    const effectiveBody = (await effective.json()) as {
      permissions: string[];
    };
    expect(effectiveBody.permissions).toContain(PERMISSION_FILES_WRITE);
  });

  test('same role, different groups → different checks', async () => {
    const signUp = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/sign-up', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'secrets-member@example.com',
          password: 'password123',
          name: 'Secrets Member',
        }),
      }),
    );
    expect(signUp.status).toBe(200);
    const link = [...sentEmails]
      .reverse()
      .find((m) => m.to === 'secrets-member@example.com')
      ?.body.match(/https?:\/\/\S+/)?.[0];
    expect(link).toBeTruthy();
    const verify = await handleAuthRequest(
      ctx,
      new Request(`http://127.0.0.1:6110/verify-email${new URL(link!).search}`),
    );
    expect(verify.status).toBe(302);
    const otherCookie = cookieHeaderFrom(verify);

    const adminSession = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/session', {
        headers: { cookie: adminCookie },
      }),
    );
    const adminOrgId = ((await adminSession.json()) as { orgId: string }).orgId;

    const invite = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/orgs/members/invite', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: adminCookie,
        },
        body: JSON.stringify({
          email: 'secrets-member@example.com',
          role: 'org_member',
        }),
      }),
    );
    expect(invite.status).toBe(200);

    await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/orgs/switch', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: otherCookie,
        },
        body: JSON.stringify({ orgId: adminOrgId }),
      }),
    );

    const membersRes = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/orgs/members', {
        headers: { cookie: adminCookie },
      }),
    );
    const otherUserId = (
      (await membersRes.json()) as {
        members: Array<{ userId: string; email: string }>;
      }
    ).members.find((m) => m.email === 'secrets-member@example.com')!.userId;

    const create = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/permission-groups', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: adminCookie,
        },
        body: JSON.stringify({
          name: 'Secret keepers',
          permissions: [PERMISSION_SECRETS_WRITE],
        }),
      }),
    );
    expect(create.status).toBe(201);
    const secretsGroupId = ((await create.json()) as { group: { id: string } })
      .group.id;

    const assignOther = await handleAuthRequest(
      ctx,
      new Request(
        `http://127.0.0.1:6110/permission-groups/${encodeURIComponent(secretsGroupId)}/members`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            cookie: adminCookie,
          },
          body: JSON.stringify({ userId: otherUserId }),
        },
      ),
    );
    expect(assignOther.status).toBe(200);

    // Both are org_member; DEMO_VIEWER has files.write group, other has secrets.write.
    expect(
      await checkPermission(ctx, memberCookie, PERMISSION_FILES_WRITE),
    ).toBe(true);
    expect(
      await checkPermission(ctx, memberCookie, PERMISSION_SECRETS_WRITE),
    ).toBe(false);
    expect(
      await checkPermission(ctx, otherCookie, PERMISSION_FILES_WRITE),
    ).toBe(false);
    expect(
      await checkPermission(ctx, otherCookie, PERMISSION_SECRETS_WRITE),
    ).toBe(true);
  });

  test('non-admins cannot mutate groups', async () => {
    const create = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/permission-groups', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: memberCookie,
        },
        body: JSON.stringify({
          name: 'Nope',
          permissions: [PERMISSION_FILES_WRITE],
        }),
      }),
    );
    expect(create.status).toBe(403);

    const del = await handleAuthRequest(
      ctx,
      new Request(
        `http://127.0.0.1:6110/permission-groups/${encodeURIComponent(filesGroupId)}`,
        {
          method: 'DELETE',
          headers: { cookie: memberCookie },
        },
      ),
    );
    expect(del.status).toBe(403);
  });

  test('parseSsoPermissionGroupIds reads roleMappingJson', () => {
    expect(parseSsoPermissionGroupIds(null)).toEqual([]);
    expect(
      parseSsoPermissionGroupIds(
        JSON.stringify({ permissionGroupIds: ['pg_a', 'pg_b', 'pg_a'] }),
      ),
    ).toEqual(['pg_a', 'pg_b']);
    expect(parseSsoPermissionGroupIds('{not-json')).toEqual([]);
  });

  afterAll(async () => {
    await ctx?.close();
    await testDb?.drop();
  });
});
