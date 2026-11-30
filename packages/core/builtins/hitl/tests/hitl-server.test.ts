import { describe, expect, test } from 'bun:test';

import { createApprovalsStore } from '@agentos/core/builtins/hitl/api/lib/approvals-store';
import type {
  Approval,
  ApprovalStatus,
  DbStoreClient,
} from '@agentos/core/builtins/hitl/api/lib/db-store-client';
import { handleHitlRequest } from '@agentos/core/builtins/hitl/api/lib/handle-request';
import { resolveSessionOrgId } from '@agentos/core/builtins/hitl/api/lib/resolve-org';

function mockDb(
  fail = false,
  backing = new Map<string, Approval>(),
): DbStoreClient & { backing: Map<string, Approval> } {
  return {
    backing,
    async insert(approval) {
      if (fail) throw new Error('connection refused');
      backing.set(approval.id, approval);
      return approval;
    },
    async query(filter?: { status?: ApprovalStatus; userId?: string }) {
      if (fail) throw new Error('connection refused');
      let all = [...backing.values()].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
      if (filter?.status) all = all.filter((a) => a.status === filter.status);
      if (filter?.userId) all = all.filter((a) => a.userId === filter.userId);
      return all;
    },
    async get(id) {
      if (fail) throw new Error('connection refused');
      return backing.get(id);
    },
    async findByIdempotencyKey(orgId, idempotencyKey) {
      if (fail) throw new Error('connection refused');
      return [...backing.values()].find(
        (a) => a.orgId === orgId && a.idempotencyKey === idempotencyKey,
      );
    },
    async update(approval) {
      if (fail) throw new Error('connection refused');
      backing.set(approval.id, approval);
      return approval;
    },
  };
}

describe('builtin hitl server', () => {
  test('health OK; create → list → resolve', async () => {
    const store = createApprovalsStore(mockDb());

    const health = await handleHitlRequest(
      store,
      new Request('http://127.0.0.1:6114/health'),
    );
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true, backend: 'db-store' });

    const created = await handleHitlRequest(
      store,
      new Request('http://127.0.0.1:6114/approvals', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Approve payout',
          body: '$100',
          metadata: { amount: 100 },
        }),
      }),
    );
    expect(created.status).toBe(201);
    const approval = (await created.json()) as {
      id: string;
      status: string;
      title: string;
    };
    expect(approval.status).toBe('pending');
    expect(approval.title).toBe('Approve payout');

    const listed = await handleHitlRequest(
      store,
      new Request('http://127.0.0.1:6114/approvals?status=pending'),
    );
    expect(listed.status).toBe(200);
    const listBody = (await listed.json()) as { approvals: unknown[] };
    expect(listBody.approvals).toHaveLength(1);

    const resolved = await handleHitlRequest(
      store,
      new Request(`http://127.0.0.1:6114/approvals/${approval.id}/resolve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision: 'approved' }),
      }),
    );
    expect(resolved.status).toBe(200);
    expect(await resolved.json()).toMatchObject({
      id: approval.id,
      status: 'approved',
    });
  });

  test('bad create / missing / double resolve', async () => {
    const store = createApprovalsStore(mockDb());

    const bad = await handleHitlRequest(
      store,
      new Request('http://127.0.0.1:6114/approvals', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      }),
    );
    expect(bad.status).toBe(400);

    const missing = await handleHitlRequest(
      store,
      new Request('http://127.0.0.1:6114/approvals/missing/resolve', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision: 'approved' }),
      }),
    );
    expect(missing.status).toBe(404);

    const created = await handleHitlRequest(
      store,
      new Request('http://127.0.0.1:6114/approvals', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Once' }),
      }),
    );
    const { id } = (await created.json()) as { id: string };

    await handleHitlRequest(
      store,
      new Request(`http://127.0.0.1:6114/approvals/${id}/resolve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision: 'rejected' }),
      }),
    );

    const again = await handleHitlRequest(
      store,
      new Request(`http://127.0.0.1:6114/approvals/${id}/resolve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision: 'approved' }),
      }),
    );
    expect(again.status).toBe(409);
  });

  test('create → restart → list / approve', async () => {
    const backing = new Map<string, Approval>();
    const storeA = createApprovalsStore(mockDb(false, backing));

    const created = await handleHitlRequest(
      storeA,
      new Request('http://127.0.0.1:6114/approvals', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Survive restart' }),
      }),
    );
    const approval = (await created.json()) as { id: string };
    expect(created.status).toBe(201);

    // New process = new store over same durable backing.
    const storeB = createApprovalsStore(mockDb(false, backing));
    const listed = await handleHitlRequest(
      storeB,
      new Request('http://127.0.0.1:6114/approvals?status=pending'),
    );
    const listBody = (await listed.json()) as { approvals: Approval[] };
    expect(listBody.approvals).toHaveLength(1);
    expect(listBody.approvals[0]?.id).toBe(approval.id);

    const resolved = await handleHitlRequest(
      storeB,
      new Request(`http://127.0.0.1:6114/approvals/${approval.id}/resolve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision: 'approved' }),
      }),
    );
    expect(resolved.status).toBe(200);
    expect(await resolved.json()).toMatchObject({
      id: approval.id,
      status: 'approved',
    });
  });

  test('db-store down → 502', async () => {
    const store = createApprovalsStore(mockDb(true));
    const fail = await handleHitlRequest(
      store,
      new Request('http://127.0.0.1:6114/approvals', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Nope' }),
      }),
    );
    expect(fail.status).toBe(502);
  });

  test('resolve publishes hitl.resolved', async () => {
    const store = createApprovalsStore(mockDb());
    const published: unknown[] = [];
    const created = await handleHitlRequest(
      store,
      new Request('http://127.0.0.1:6114/approvals', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Ship it' }),
      }),
    );
    const { id } = (await created.json()) as { id: string };

    const resolved = await handleHitlRequest(
      store,
      new Request(`http://127.0.0.1:6114/approvals/${id}/resolve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision: 'approved' }),
      }),
      {
        publishResolved: async (payload) => {
          published.push(payload);
        },
      },
    );
    expect(resolved.status).toBe(200);
    expect(published).toEqual([
      {
        approvalId: id,
        decision: 'approved',
        title: 'Ship it',
        resolvedAt: expect.any(String),
      },
    ]);
  });

  test('GET /approvals/:id returns one approval, 404 when unknown', async () => {
    const store = createApprovalsStore(mockDb());
    const created = await handleHitlRequest(
      store,
      new Request('http://127.0.0.1:6114/approvals', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Look me up' }),
      }),
    );
    const { id } = (await created.json()) as { id: string };

    const found = await handleHitlRequest(
      store,
      new Request(`http://127.0.0.1:6114/approvals/${id}`),
    );
    expect(found.status).toBe(200);
    expect(await found.json()).toMatchObject({ id, status: 'pending' });

    const missing = await handleHitlRequest(
      store,
      new Request('http://127.0.0.1:6114/approvals/nope'),
    );
    expect(missing.status).toBe(404);

    const failing = await handleHitlRequest(
      createApprovalsStore(mockDb(true)),
      new Request(`http://127.0.0.1:6114/approvals/${id}`),
    );
    expect(failing.status).toBe(502);
  });

  test('events carry the caller org; create publishes hitl.requested', async () => {
    const store = createApprovalsStore(mockDb());
    const events: Array<[string, unknown, string | undefined]> = [];
    const options = {
      resolveOrgId: async () => 'org-a',
      publishRequested: async (payload: unknown, orgId?: string) => {
        events.push(['requested', payload, orgId]);
      },
      publishResolved: async (payload: unknown, orgId?: string) => {
        events.push(['resolved', payload, orgId]);
      },
    };
    const created = await handleHitlRequest(
      store,
      new Request('http://127.0.0.1:6114/approvals', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Org scoped' }),
      }),
      options,
    );
    const { id } = (await created.json()) as { id: string };
    await handleHitlRequest(
      store,
      new Request(`http://127.0.0.1:6114/approvals/${id}/resolve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision: 'rejected' }),
      }),
      options,
    );
    expect(events).toEqual([
      ['requested', { approvalId: id, title: 'Org scoped' }, 'org-a'],
      [
        'resolved',
        expect.objectContaining({ approvalId: id, decision: 'rejected' }),
        'org-a',
      ],
    ]);
  });

  test('a failing org lookup or publisher never fails the request', async () => {
    const store = createApprovalsStore(mockDb());
    const created = await handleHitlRequest(
      store,
      new Request('http://127.0.0.1:6114/approvals', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Resilient' }),
      }),
      {
        resolveOrgId: async () => {
          throw new Error('auth down');
        },
        publishRequested: async () => {
          throw new Error('events down');
        },
      },
    );
    expect(created.status).toBe(201);
  });
});

describe('resolveSessionOrgId', () => {
  const req = (cookie?: string) =>
    new Request('http://x/approvals', cookie ? { headers: { cookie } } : {});

  test('reads the org from the auth session and never trusts headers', async () => {
    const seen: Array<{ url: string; cookie: string | null }> = [];
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      seen.push({
        url,
        cookie: new Headers(init?.headers).get('cookie'),
      });
      return Response.json({ orgId: 'org-9' });
    }) as unknown as typeof fetch;
    expect(await resolveSessionOrgId(req('sid=1'), {}, fetchImpl)).toBe(
      'org-9',
    );
    expect(seen).toEqual([
      { url: 'http://127.0.0.1:6110/session', cookie: 'sid=1' },
    ]);
    expect(
      await resolveSessionOrgId(
        new Request('http://x', { headers: { 'x-agentos-org-id': 'evil' } }),
        {},
        fetchImpl,
      ),
    ).toBeUndefined();
  });

  test('is undefined on auth errors, non-OK and missing org', async () => {
    const mk = (impl: () => Promise<Response>) =>
      resolveSessionOrgId(req('sid=1'), {}, impl as unknown as typeof fetch);
    expect(await mk(async () => new Response('{}', { status: 401 }))).toBe(
      undefined,
    );
    expect(await mk(async () => Response.json({ orgId: null }))).toBe(
      undefined,
    );
    expect(
      await mk(async () => {
        throw new Error('down');
      }),
    ).toBeUndefined();
  });

  test('uses the gateway URL when configured', async () => {
    let target = '';
    const fetchImpl = (async (url: string) => {
      target = url;
      return Response.json({ orgId: 'o' });
    }) as unknown as typeof fetch;
    await resolveSessionOrgId(
      req('c=1'),
      { AGENT_OS_GLOBAL_GATEWAY_URL: 'http://gw/' },
      fetchImpl,
    );
    expect(target).toBe('http://gw/api/ext/auth/session');
  });
});

describe('hitl per-user + idempotency (ticket 140)', () => {
  test('same orgId + idempotencyKey returns existing approval', async () => {
    const store = createApprovalsStore(mockDb());
    const first = await store.create({
      title: 'Pay',
      userId: 'u1',
      orgId: 'org-a',
      idempotencyKey: 'run:step-1',
    });
    const second = await store.create({
      title: 'Pay again',
      userId: 'u1',
      orgId: 'org-a',
      idempotencyKey: 'run:step-1',
    });
    expect(second.id).toBe(first.id);
    expect(second.title).toBe('Pay');
  });

  test('list/resolve scoped to session user', async () => {
    const store = createApprovalsStore(mockDb());
    await store.create({ title: 'Mine', userId: 'alice', orgId: 'o1' });
    await store.create({ title: 'Theirs', userId: 'bob', orgId: 'o1' });

    const listed = await handleHitlRequest(
      store,
      new Request('http://127.0.0.1:6114/approvals'),
      {
        resolveActor: async () => ({
          userId: 'alice',
          orgId: 'o1',
          isSystemAdmin: false,
        }),
      },
    );
    const body = (await listed.json()) as {
      approvals: Array<{ title: string }>;
    };
    expect(body.approvals.map((a) => a.title)).toEqual(['Mine']);

    const bobApproval = (await store.list()).find((a) => a.userId === 'bob')!;
    const denied = await handleHitlRequest(
      store,
      new Request(`http://127.0.0.1:6114/approvals/${bobApproval.id}/resolve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision: 'approved' }),
      }),
      {
        resolveActor: async () => ({
          userId: 'alice',
          orgId: 'o1',
          isSystemAdmin: false,
        }),
      },
    );
    expect(denied.status).toBe(404);
  });

  test('unscoped GET hides user-owned approvals; service principal can read them', async () => {
    const store = createApprovalsStore(mockDb());
    const created = await store.create({
      title: 'Pay Acme',
      userId: 'u1',
      orgId: 'o1',
      source: 'invoice-bot',
    });

    const denied = await handleHitlRequest(
      store,
      new Request(`http://127.0.0.1:6114/approvals/${created.id}`),
    );
    expect(denied.status).toBe(404);

    const allowed = await handleHitlRequest(
      store,
      new Request(`http://127.0.0.1:6114/approvals/${created.id}`),
      { isServicePrincipal: () => true },
    );
    expect(allowed.status).toBe(200);
    expect(await allowed.json()).toMatchObject({ id: created.id });
  });

  test('auth.org_join approvals stay visible to other signed-in users', async () => {
    const store = createApprovalsStore(mockDb());
    const created = await store.create({
      title: 'Join Acme',
      userId: 'requester',
      orgId: 'o1',
      metadata: { kind: 'auth.org_join' },
    });

    const listed = await handleHitlRequest(
      store,
      new Request('http://127.0.0.1:6114/approvals'),
      {
        resolveActor: async () => ({
          userId: 'admin',
          orgId: 'o1',
          isSystemAdmin: false,
        }),
      },
    );
    const body = (await listed.json()) as {
      approvals: Array<{ id: string }>;
    };
    expect(body.approvals.map((a) => a.id)).toEqual([created.id]);
  });

  test('double resolve publishes hitl.resolved once', async () => {
    const store = createApprovalsStore(mockDb());
    const created = await store.create({
      title: 'Once',
      userId: 'u1',
      orgId: 'o1',
    });
    const published: unknown[] = [];
    const opts = {
      resolveActor: async () => ({
        userId: 'u1',
        orgId: 'o1',
        isSystemAdmin: false,
      }),
      publishResolved: async (payload: unknown) => {
        published.push(payload);
      },
    };
    const first = await handleHitlRequest(
      store,
      new Request(`http://127.0.0.1:6114/approvals/${created.id}/resolve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision: 'approved' }),
      }),
      opts,
    );
    expect(first.status).toBe(200);
    const second = await handleHitlRequest(
      store,
      new Request(`http://127.0.0.1:6114/approvals/${created.id}/resolve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision: 'rejected' }),
      }),
      opts,
    );
    expect(second.status).toBe(409);
    expect(published).toHaveLength(1);
  });
});
