import { describe, expect, test } from 'bun:test';

import {
  checkPlanMeterLimit,
  createMemoryUsageCountersStore,
  gateMonthlyMeter,
  METER_EMAIL_PLATFORM,
  USAGE_LIMIT_REACHED,
} from '@agentos/core/usage';
import { createMemoryPlansStore } from '@agentos/core/plans';

describe('plan meter gate', () => {
  test('allows when no plan limit', async () => {
    const plans = createMemoryPlansStore();
    await plans.ensureDefaultPlan();
    await plans.assignOrgPlan('org-a', { planId: 'default' });
    const result = await checkPlanMeterLimit({
      orgId: 'org-a',
      meter: METER_EMAIL_PLATFORM,
      limitKey: 'emailPerMonth',
      used: 100,
      plans,
    });
    expect(result.ok).toBe(true);
  });

  test('blocks when over emailPerMonth', async () => {
    const plans = createMemoryPlansStore();
    const plan = await plans.createPlan({
      id: 'starter',
      name: 'Starter',
      limits: { emailPerMonth: 2 },
    });
    await plans.assignOrgPlan('org-b', { planId: plan.id });
    const result = await checkPlanMeterLimit({
      orgId: 'org-b',
      meter: METER_EMAIL_PLATFORM,
      limitKey: 'emailPerMonth',
      used: 2,
      delta: 1,
      plans,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe(USAGE_LIMIT_REACHED);
      expect(result.limit).toBe(2);
    }
  });

  test('limitsDisabled skips enforcement', async () => {
    const plans = createMemoryPlansStore();
    const plan = await plans.createPlan({
      id: 'tiny',
      name: 'Tiny',
      limits: { emailPerMonth: 1 },
    });
    await plans.assignOrgPlan('org-c', { planId: plan.id });
    const result = await checkPlanMeterLimit({
      orgId: 'org-c',
      meter: METER_EMAIL_PLATFORM,
      limitKey: 'emailPerMonth',
      used: 99,
      plans,
      limitsDisabled: true,
    });
    expect(result.ok).toBe(true);
  });

  test('gateMonthlyMeter reads counters', async () => {
    const plans = createMemoryPlansStore();
    const plan = await plans.createPlan({
      id: 'mail',
      name: 'Mail',
      limits: { emailPerMonth: 5 },
    });
    await plans.assignOrgPlan('org-d', { planId: plan.id });
    const counters = createMemoryUsageCountersStore();
    await counters.increment('org-d', '2026-11', METER_EMAIL_PLATFORM, 5);
    const blocked = await gateMonthlyMeter({
      counters,
      orgId: 'org-d',
      meter: METER_EMAIL_PLATFORM,
      limitKey: 'emailPerMonth',
      plans,
      period: '2026-11',
    });
    expect(blocked.ok).toBe(false);
  });
});
