import { describe, expect, test } from 'bun:test';

import {
  createConnectionVault,
  createMemoryCollection,
  createMemoryConnectionVault,
  createMemoryPlatformStore,
  createPlatformService,
  type ConnectionRecord,
  type PlatformService,
} from '@agentos/core/platform';

import { handlePlatformRequest } from '../api/lib/handle-request';

const KEY = crypto.getRandomValues(new Uint8Array(32));
const DB_URL = 'postgres://app:hunter2@db.example.com:5432/app';
const BASE = 'http://127.0.0.1:6124';

function harness(opts: { admin?: boolean; service?: PlatformService } = {}) {
  const service =
    opts.service ??
    createPlatformService({
      store: createMemoryPlatformStore(),
      vault: createMemoryConnectionVault(KEY),
    });
  const admin = opts.admin ?? true;
  const call = (
    method: string,
    path: string,
    body?: unknown,
    cookie = 'session=ok',
  ) =>
    handlePlatformRequest(
      { service, checkSystemAdmin: async () => admin },
      new Request(`${BASE}${path}`, {
        method,
        headers: {
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
          ...(cookie ? { cookie } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      }),
    );
  return { service, call };
}

type Call = ReturnType<typeof harness>['call'];

async function createClientAndProject(call: Call) {
  const client = (await (
    await call('POST', '/clients', { name: 'Acme Agency', planTier: 'pro' })
  ).json()) as { id: string; slug: string };
  const projectRes = await call('POST', `/clients/${client.id}/projects`, {
    name: 'Storefront',
    databaseUrl: DB_URL,
  });
  const project = (await projectRes.json()) as { id: string };
  return { client, project, projectRes };
}

describe('platform HTTP access (ticket 181)', () => {
  test('health is public', async () => {
    const { service } = harness();
    const res = await handlePlatformRequest(
      { service, checkSystemAdmin: async () => false },
      new Request(`${BASE}/health`),
    );
    expect(res.status).toBe(200);
  });

  test('non-admin without cookie is 401; with cookie is 403', async () => {
    const { call } = harness({ admin: false });
    expect((await call('GET', '/clients', undefined, '')).status).toBe(401);
    expect((await call('GET', '/clients')).status).toBe(403);
  });
});

describe('clients', () => {
  test('creates a client with defaults and derived slug', async () => {
    const { call } = harness();
    const res = await call('POST', '/clients', { name: 'Acme Agency' });
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      slug: string;
      planTier: string;
      builtinPool: string;
    };
    expect(body.slug).toBe('acme-agency');
    expect(body.planTier).toBe('payg');
    expect(body.builtinPool).toBe('shared');
  });

  test('rejects duplicate slugs and invalid plan tier', async () => {
    const { call } = harness();
    await call('POST', '/clients', { name: 'Acme' });
    expect((await call('POST', '/clients', { name: 'Acme' })).status).toBe(409);
    const bad = await call('POST', '/clients', {
      name: 'Zed',
      planTier: 'gold',
    });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: string }).error).toBe(
      'invalid_plan_tier',
    );
  });
});

describe('projects: BYO database + default capabilities + environments', () => {
  test('creates a project with all optional capabilities on and three default environments', async () => {
    const { call } = harness();
    const { project, projectRes } = await createClientAndProject(call);
    expect(projectRes.status).toBe(201);

    const caps = (await (
      await call('GET', `/projects/${project.id}/capabilities`)
    ).json()) as {
      locked: Record<string, boolean>;
      optional: Record<string, boolean>;
    };
    expect(caps.locked.auth).toBe(true);
    expect(Object.values(caps.optional).every((v) => v)).toBe(true);
    expect(caps.optional.sandboxes).toBe(true);

    const envs = (await (
      await call('GET', `/projects/${project.id}/environments`)
    ).json()) as { items: Array<{ slug: string; isDefault: boolean }> };
    expect(envs.items.map((e) => e.slug)).toEqual([
      'development',
      'release-candidate',
      'production',
    ]);
    expect(envs.items.every((e) => e.isDefault)).toBe(true);
  });

  test('connection string is never returned by any endpoint', async () => {
    const { call } = harness();
    const { client, project } = await createClientAndProject(call);
    const responses = await Promise.all([
      call('GET', `/clients/${client.id}/projects`),
      call('GET', `/projects/${project.id}`),
      call('GET', `/projects/${project.id}/environments`),
    ]);
    for (const res of responses) {
      const text = await res.text();
      expect(text).not.toContain('hunter2');
      expect(text).not.toContain(DB_URL);
    }
    const projectBody = (await (
      await call('GET', `/projects/${project.id}`)
    ).json()) as {
      database: {
        configured: boolean;
        hostHint: string;
        connectionRef: string;
      };
    };
    expect(projectBody.database.configured).toBe(true);
    expect(projectBody.database.hostHint).toBe('db.example.com:5432');
    expect(projectBody.database.connectionRef.startsWith('conn_')).toBe(true);
  });

  test('project create requires a Postgres databaseUrl', async () => {
    const { call } = harness();
    const { client } = await createClientAndProject(call);
    const res = await call('POST', `/clients/${client.id}/projects`, {
      name: 'No DB',
      databaseUrl: 'libsql://x.turso.io',
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe(
      'invalid_database_url',
    );
  });

  test('capability PUT rejects disabling locked core and applies optional toggles', async () => {
    const { call } = harness();
    const { project } = await createClientAndProject(call);

    const locked = await call('PUT', `/projects/${project.id}/capabilities`, {
      auth: false,
    });
    expect(locked.status).toBe(400);
    expect(((await locked.json()) as { error: string }).error).toBe(
      'locked_core_capability',
    );

    const ok = await call('PUT', `/projects/${project.id}/capabilities`, {
      sms: false,
    });
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { optional: Record<string, boolean> };
    expect(body.optional.sms).toBe(false);
    expect(body.optional.files).toBe(true);
  });

  test('database rotation keeps the URL out of responses', async () => {
    const { call } = harness();
    const { project } = await createClientAndProject(call);
    const res = await call('PUT', `/projects/${project.id}/database`, {
      databaseUrl: 'postgres://app:rotated-secret@new-db.example.com/app',
    });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain('rotated-secret');
    expect(text).toContain('new-db.example.com');
  });
});

describe('environments (ticket 194)', () => {
  test('default environments cannot be deleted; custom ones can', async () => {
    const { call } = harness();
    const { project } = await createClientAndProject(call);

    const forbidden = await call(
      'DELETE',
      `/projects/${project.id}/environments/production`,
    );
    expect(forbidden.status).toBe(403);
    expect(((await forbidden.json()) as { error: string }).error).toBe(
      'cannot_delete_default_environment',
    );

    const created = await call('POST', `/projects/${project.id}/environments`, {
      slug: 'preview-qa',
    });
    expect(created.status).toBe(201);
    const deleted = await call(
      'DELETE',
      `/projects/${project.id}/environments/preview-qa`,
    );
    expect(deleted.status).toBe(200);
  });

  test('duplicate environment slugs conflict', async () => {
    const { call } = harness();
    const { project } = await createClientAndProject(call);
    const res = await call('POST', `/projects/${project.id}/environments`, {
      slug: 'development',
    });
    expect(res.status).toBe(409);
  });

  test('environment status and https url can be updated', async () => {
    const { call } = harness();
    const { project } = await createClientAndProject(call);
    const res = await call(
      'PATCH',
      `/projects/${project.id}/environments/development`,
      { status: 'ready', url: 'https://dev.example.app' },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; url: string };
    expect(body.status).toBe('ready');
    expect(body.url).toBe('https://dev.example.app/');

    const bad = await call(
      'PATCH',
      `/projects/${project.id}/environments/development`,
      { url: 'http://insecure.example' },
    );
    expect(bad.status).toBe(400);
  });
});

describe('fail-closed vault (no AGENT_OS_PLATFORM_SECRETS_KEY)', () => {
  test('creating a project returns 503 vault_unavailable', async () => {
    const service = createPlatformService({
      store: createMemoryPlatformStore(),
      vault: createConnectionVault({
        key: null,
        collection: createMemoryCollection<ConnectionRecord>(),
      }),
    });
    const { call } = harness({ service });
    const client = (await (
      await call('POST', '/clients', { name: 'Acme' })
    ).json()) as { id: string };
    const res = await call('POST', `/clients/${client.id}/projects`, {
      name: 'Storefront',
      databaseUrl: DB_URL,
    });
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: string }).error).toBe(
      'vault_unavailable',
    );
  });
});
