import { afterAll, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  DEMO_ADMIN,
  DEMO_VIEWER,
} from '@agentos/core/builtins/auth/api/lib/constants';
import { createAuth } from '@agentos/core/builtins/auth/api/lib/create-auth';
import { handleAuthRequest } from '@agentos/core/builtins/auth/api/lib/handle-request';
import { loadPermissionCatalog } from '@agentos/core/builtins/auth/api/lib/permission-catalog';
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

describe('permission catalog', () => {
  let testDb: TestDatabase;
  let ctx: Awaited<ReturnType<typeof createAuth>>;
  let fixtureRoot: string;

  test('loadPermissionCatalog includes seeded builtins', async () => {
    fixtureRoot = mkdtempSync(join(tmpdir(), 'agentos-perm-api-'));
    const builtinsDir = join(fixtureRoot, 'builtins');
    const extensionsDir = join(fixtureRoot, 'extensions');
    mkdirSync(extensionsDir, { recursive: true });

    for (const [id, meta] of [
      [
        'files',
        {
          name: 'Files',
          permissions: {
            resource: 'files',
            label: 'Files',
            actions: [
              { id: 'read', label: 'View files' },
              { id: 'write', label: 'Upload, edit, delete' },
            ],
          },
        },
      ],
      [
        'ai',
        {
          name: 'AI',
          permissions: {
            resource: 'integrations',
            label: 'Integrations',
            actions: [
              {
                id: 'manage',
                label: 'Configure AI, email, and SMS providers',
              },
            ],
          },
        },
      ],
    ] as const) {
      const dir = join(builtinsDir, id);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'meta.json'), JSON.stringify(meta));
    }

    const catalog = await loadPermissionCatalog({
      builtinsDir,
      extensionsDir,
      enabledById: null,
    });
    expect(catalog.resources.map((r) => r.resource).sort()).toEqual([
      'files',
      'integrations',
    ]);
    expect(
      catalog.resources
        .find((r) => r.resource === 'files')
        ?.actions.map((a) => a.permission),
    ).toEqual(['files.read', 'files.write']);
    expect(
      catalog.resources.find((r) => r.resource === 'integrations')?.actions[0]
        ?.label,
    ).toBe('Configure AI, email, and SMS providers');
  });

  test('GET /permission-catalog requires auth and returns resources', async () => {
    testDb = await createTestDatabase('auth_perm_catalog');
    ctx = await createAuth({
      databaseUrl: testDb.url,
      baseURL: 'http://127.0.0.1:6110',
      appOrigin: 'http://localhost:5173',
      secret: 'test-secret-at-least-32-characters-long!!',
      orgJoinHitl: memoryOrgJoinHitl(),
    });

    const denied = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/permission-catalog'),
    );
    expect(denied.status).toBe(401);

    const signIn = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/sign-in', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: DEMO_ADMIN.email,
          password: DEMO_ADMIN.password,
        }),
      }),
    );
    expect(signIn.status).toBe(200);
    const cookie = cookieHeaderFrom(signIn);

    const res = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/permission-catalog', {
        headers: { cookie },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      resources: Array<{
        resource: string;
        actions: Array<{ permission: string; label: string }>;
      }>;
    };
    expect(Array.isArray(body.resources)).toBe(true);
    const files = body.resources.find((r) => r.resource === 'files');
    const integrations = body.resources.find(
      (r) => r.resource === 'integrations',
    );
    expect(files?.actions.map((a) => a.permission)).toContain('files.read');
    expect(files?.actions.map((a) => a.permission)).toContain('files.write');
    expect(integrations?.actions[0]?.permission).toBe('integrations.manage');
    expect(integrations?.actions[0]?.label).toMatch(/AI/i);

    const viewerSignIn = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/sign-in', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: DEMO_VIEWER.email,
          password: DEMO_VIEWER.password,
        }),
      }),
    );
    expect(viewerSignIn.status).toBe(200);
    const viewerRes = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/permission-catalog', {
        headers: { cookie: cookieHeaderFrom(viewerSignIn) },
      }),
    );
    expect(viewerRes.status).toBe(200);
  });

  afterAll(async () => {
    if (fixtureRoot) rmSync(fixtureRoot, { recursive: true, force: true });
    await ctx?.close();
    await testDb?.drop();
  });
});
