import { describe, expect, test } from 'bun:test';

import { createMemoryPlansStore } from '@agentos/core/plans';

import { METER_AI_PLATFORM_SPEND_CENTS } from '../api/lib/constants';
import { createPlanUsageGate } from '../api/lib/plan-usage-gate';
import { createMemoryUsageCountersStore } from '../api/lib/usage-meter';

describe('createPlanUsageGate', () => {
  test('blocks when platform spend exceeds aiSpendCentsPerMonth', async () => {
    const plans = createMemoryPlansStore();
    const plan = await plans.createPlan({
      id: 'ai-tiny',
      name: 'AI Tiny',
      limits: { aiSpendCentsPerMonth: 100 },
    });
    await plans.assignOrgPlan('org-ai', { planId: plan.id });
    const counters = createMemoryUsageCountersStore();
    await counters.increment(
      'org-ai',
      '2026-11',
      METER_AI_PLATFORM_SPEND_CENTS,
      100,
    );

    const gate = createPlanUsageGate({
      counters,
      plans,
      period: () => '2026-11',
      notifySoftLimit: async () => {},
      onLimitReached: async () => {},
    });

    const result = await gate({
      orgId: 'org-ai',
      source: 'platform',
      operation: 'generate-text',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('usage_limit_reached');
      expect(result.limit).toBe(100);
      expect(result.meter).toBe(METER_AI_PLATFORM_SPEND_CENTS);
    }
  });

  test('soft-warns once near threshold', async () => {
    const plans = createMemoryPlansStore();
    const plan = await plans.createPlan({
      id: 'ai-soft',
      name: 'AI Soft',
      limits: { aiSpendCentsPerMonth: 100 },
    });
    await plans.assignOrgPlan('org-soft', { planId: plan.id });
    const counters = createMemoryUsageCountersStore();
    await counters.increment(
      'org-soft',
      '2026-11',
      METER_AI_PLATFORM_SPEND_CENTS,
      80,
    );

    let softCalls = 0;
    const gate = createPlanUsageGate({
      counters,
      plans,
      period: () => '2026-11',
      softLimitRatio: 0.8,
      notifySoftLimit: async () => {
        softCalls += 1;
      },
      onLimitReached: async () => {},
    });

    const first = await gate({
      orgId: 'org-soft',
      source: 'platform',
      operation: 'chat',
    });
    expect(first.ok).toBe(true);
    expect(softCalls).toBe(1);

    const second = await gate({
      orgId: 'org-soft',
      source: 'platform',
      operation: 'chat',
    });
    expect(second.ok).toBe(true);
    expect(softCalls).toBe(1);
  });

  test('limitsDisabled allows over-quota', async () => {
    const plans = createMemoryPlansStore();
    const plan = await plans.createPlan({
      id: 'ai-off',
      name: 'AI Off',
      limits: { aiSpendCentsPerMonth: 1 },
    });
    await plans.assignOrgPlan('org-off', { planId: plan.id });
    const counters = createMemoryUsageCountersStore();
    await counters.increment(
      'org-off',
      '2026-11',
      METER_AI_PLATFORM_SPEND_CENTS,
      50,
    );

    const gate = createPlanUsageGate({
      counters,
      plans,
      limitsDisabled: true,
      period: () => '2026-11',
    });

    const result = await gate({
      orgId: 'org-off',
      source: 'platform',
      operation: 'generate-text',
    });
    expect(result.ok).toBe(true);
  });
});
