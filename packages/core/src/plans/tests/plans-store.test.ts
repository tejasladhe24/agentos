import { describe, expect, test } from 'bun:test';

import { DEFAULT_PLAN_ID } from '../lib/constants';
import {
  assignDefaultPlanToOrg,
  createMemoryPlansStore,
} from '../lib/plans-store';

describe('memory plans store', () => {
  test('ensureDefaultPlan + assign org', async () => {
    const store = createMemoryPlansStore();
    const plan = await store.ensureDefaultPlan();
    expect(plan.id).toBe(DEFAULT_PLAN_ID);
    await assignDefaultPlanToOrg(store, 'org-1');
    expect(await store.getOrgPlan('org-1')).toMatchObject({
      orgId: 'org-1',
      planId: DEFAULT_PLAN_ID,
    });
    // idempotent
    await assignDefaultPlanToOrg(store, 'org-1');
    expect((await store.listOrgPlans()).length).toBe(1);
  });

  test('create / update / list plans', async () => {
    const store = createMemoryPlansStore();
    await store.ensureDefaultPlan();
    const pro = await store.createPlan({
      id: 'pro',
      name: 'Pro',
      extensions: ['invoice-bot'],
      limits: { seats: 10, aiSpendCentsPerMonth: 2000 },
    });
    expect(pro.limits.seats).toBe(10);
    const updated = await store.updatePlan('pro', {
      limits: { seats: 20, aiSpendCentsPerMonth: 2000 },
    });
    expect(updated.limits.seats).toBe(20);
    await store.assignOrgPlan('org-a', {
      planId: 'pro',
      disabledExtensions: ['secrets'],
    });
    expect(await store.getOrgPlan('org-a')).toMatchObject({
      planId: 'pro',
      disabledExtensions: ['secrets'],
    });
    expect((await store.listPlans()).map((p) => p.id).sort()).toEqual([
      'default',
      'pro',
    ]);
  });
});
