import { describe, expect, test } from 'bun:test';

import { createMemoryPlansStore } from '@agentos/core/plans';

import { handlePlansRequest } from '../api/lib/handle-request';

describe('GET /comparison (ticket 177)', () => {
  test('returns plans catalog with usage for current org', async () => {
    const store = createMemoryPlansStore();
    await store.ensureDefaultPlan();
    const growth = await store.createPlan({
      id: 'growth',
      name: 'Growth',
      limits: {
        seats: 10,
        storageBytes: 1024 * 1024,
        aiSpendCentsPerMonth: 2000,
      },
    });
    await store.assignOrgPlan('org-1', { planId: growth.id });

    const res = await handlePlansRequest(
      {
        store,
        plansDisabled: false,
        resolveOrgId: async () => 'org-1',
        countOrgMembers: async () => 3,
        loadOrgUsage: async () => ({
          storageBytesUsed: 2048,
          aiSpendCentsUsed: 150,
        }),
      },
      new Request('http://127.0.0.1:6120/comparison'),
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      orgId: string;
      currentPlanId: string;
      plans: Array<{ id: string; limits: { seats?: number } }>;
      usage: {
        seatsUsed: number;
        storageBytesUsed: number;
        aiSpendCentsUsed: number;
      };
    };
    expect(body.orgId).toBe('org-1');
    expect(body.currentPlanId).toBe('growth');
    expect(body.plans.some((p) => p.id === 'growth')).toBe(true);
    expect(body.usage.seatsUsed).toBe(3);
    expect(body.usage.storageBytesUsed).toBe(2048);
    expect(body.usage.aiSpendCentsUsed).toBe(150);
  });

  test('requires session org', async () => {
    const store = createMemoryPlansStore();
    const res = await handlePlansRequest(
      { store, plansDisabled: false },
      new Request('http://127.0.0.1:6120/comparison'),
    );
    expect(res.status).toBe(401);
  });
});
