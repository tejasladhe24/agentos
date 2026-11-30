import { afterEach, describe, expect, mock, test } from 'bun:test';

import type { Approval } from '@agentos/core/api/hitl';
import {
  applyOrgJoinApproval,
  fetchApprovalForOrgJoinWatch,
  ORG_JOIN_APPROVAL_KIND,
  parseOrgJoinMeta,
} from '@agentos/core/builtins/auth/api/lib/org-join-hitl';

describe('parseOrgJoinMeta', () => {
  test('accepts a well-formed org-join metadata bag', () => {
    expect(
      parseOrgJoinMeta({
        kind: ORG_JOIN_APPROVAL_KIND,
        source: 'Org join',
        orgId: 'org-1',
        orgName: 'Acme',
        userId: 'user-1',
        email: 'hire@acme.com',
      }),
    ).toEqual({
      kind: ORG_JOIN_APPROVAL_KIND,
      source: 'Org join',
      orgId: 'org-1',
      orgName: 'Acme',
      userId: 'user-1',
      email: 'hire@acme.com',
    });
  });

  test('rejects unrelated or incomplete metadata', () => {
    expect(parseOrgJoinMeta(undefined)).toBeNull();
    expect(parseOrgJoinMeta({ kind: 'other' })).toBeNull();
    expect(
      parseOrgJoinMeta({
        kind: ORG_JOIN_APPROVAL_KIND,
        orgId: 'org-1',
        userId: '',
        email: 'a@b.com',
      }),
    ).toBeNull();
  });
});

describe('applyOrgJoinApproval', () => {
  test('ignores non org-join approvals and rejects without side effects', async () => {
    const ctx = {
      db: { client: { query: async () => ({ rows: [] }) } },
    } as never;

    const plain: Approval = {
      id: 'a1',
      title: 'Ship',
      status: 'approved',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    expect(await applyOrgJoinApproval(ctx, plain)).toBe('ignored');

    const rejected: Approval = {
      id: 'a2',
      title: 'Join',
      status: 'rejected',
      createdAt: '2026-01-01T00:00:00.000Z',
      metadata: {
        kind: ORG_JOIN_APPROVAL_KIND,
        orgId: 'org-1',
        orgName: 'Acme',
        userId: 'user-1',
        email: 'hire@acme.com',
      },
    };
    expect(await applyOrgJoinApproval(ctx, rejected)).toBe('rejected');
  });
});

describe('fetchApprovalForOrgJoinWatch', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  test('uses the service token when present instead of the plain client', async () => {
    const seen: Array<{ url: string; auth: string | null }> = [];
    globalThis.fetch = mock(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : String(input);
        seen.push({
          url,
          auth: new Headers(init?.headers).get('authorization'),
        });
        return Response.json({
          id: 'a1',
          title: 'Pay',
          status: 'approved',
          createdAt: '2026-01-01T00:00:00.000Z',
          userId: 'u1',
        });
      },
    ) as unknown as typeof fetch;

    const clientGet = mock(async () => {
      throw new Error('client should not be used when service token is set');
    });

    const approval = await fetchApprovalForOrgJoinWatch(
      'a1',
      {
        AGENT_OS_EVENTS_SERVICE_TOKEN: 'tok',
        AGENT_OS_HITL_API_BASE: 'http://hitl.test',
      },
      {
        createApproval: async () => {
          throw new Error('unused');
        },
        listApprovals: async () => [],
        getApproval: clientGet,
      },
    );

    expect(approval.id).toBe('a1');
    expect(seen).toEqual([
      {
        url: 'http://hitl.test/approvals/a1',
        auth: 'Bearer tok',
      },
    ]);
    expect(clientGet).not.toHaveBeenCalled();
  });

  test('falls back to the injected client when no service token is set', async () => {
    const approval: Approval = {
      id: 'a2',
      title: 'Join',
      status: 'approved',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const getApproval = mock(async () => approval);
    expect(
      await fetchApprovalForOrgJoinWatch(
        'a2',
        {},
        {
          createApproval: async () => {
            throw new Error('unused');
          },
          listApprovals: async () => [],
          getApproval,
        },
      ),
    ).toBe(approval);
    expect(getApproval).toHaveBeenCalledWith('a2', {});
  });
});
