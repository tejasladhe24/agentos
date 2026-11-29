import { describe, expect, test } from 'bun:test';

import type { Approval } from '@agentos/core/api/hitl';
import {
  applyOrgJoinApproval,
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
