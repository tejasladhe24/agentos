/**
 * Generic plan meter gate for email / SMS / storage (ticket 125).
 */

import { publish } from '@agentos/core/api/events';
import {
  createDbPlansStore,
  type PlanLimits,
  type PlansStore,
} from '@agentos/core/plans';
import { loadAgentosConfig } from '@agentos/core/config';

import { USAGE_LIMIT_REACHED } from './constants';
import {
  getOrgUsage,
  usagePeriodUtc,
  type UsageCountersStore,
} from './counters';

export type MeterGateResult =
  | { ok: true }
  | {
      ok: false;
      error: typeof USAGE_LIMIT_REACHED;
      message: string;
      meter: string;
      limit: number;
      used: number;
    };

export type PlanMeterKey = keyof Pick<
  PlanLimits,
  'emailPerMonth' | 'smsPerMonth' | 'storageBytes' | 'aiSpendCentsPerMonth'
>;

export async function resolveUsageLimitsDisabled(
  cwd: string = process.cwd(),
): Promise<boolean> {
  try {
    const config = await loadAgentosConfig(cwd);
    return config.tenancy.orgs === 'single';
  } catch {
    return false;
  }
}

export async function checkPlanMeterLimit(input: {
  orgId: string;
  meter: string;
  limitKey: PlanMeterKey;
  /** Units already used this period (or current storage bytes for storage). */
  used: number;
  /** Extra units this operation will add (default 1). */
  delta?: number;
  plans?: PlansStore;
  limitsDisabled?: boolean;
}): Promise<MeterGateResult> {
  if (input.limitsDisabled) return { ok: true };
  const plans = input.plans ?? createDbPlansStore();
  let limit: number | undefined;
  try {
    const assignment = await plans.getOrgPlan(input.orgId);
    const plan = assignment
      ? await plans.getPlan(assignment.planId)
      : undefined;
    limit = plan?.limits[input.limitKey];
  } catch {
    return { ok: true };
  }
  if (typeof limit !== 'number' || limit <= 0) return { ok: true };
  const next = input.used + (input.delta ?? 1);
  if (next <= limit) return { ok: true };

  void publish('usage.limit_reached', {
    orgId: input.orgId,
    meter: input.meter,
    used: input.used,
    limit,
    at: new Date().toISOString(),
  }).catch(() => {});

  return {
    ok: false,
    error: USAGE_LIMIT_REACHED,
    message: `Platform usage limit reached for ${input.meter} (${limit} / period). Use org BYOK or upgrade the plan.`,
    meter: input.meter,
    limit,
    used: input.used,
  };
}

/** Read meter value for the current UTC month, then gate. */
export async function gateMonthlyMeter(input: {
  counters: UsageCountersStore;
  orgId: string;
  meter: string;
  limitKey: PlanMeterKey;
  delta?: number;
  plans?: PlansStore;
  limitsDisabled?: boolean;
  period?: string;
}): Promise<MeterGateResult> {
  const period = input.period ?? usagePeriodUtc();
  let used = 0;
  try {
    const rows = await getOrgUsage(input.counters, input.orgId, period);
    used = rows.find((r) => r.meter === input.meter)?.value ?? 0;
  } catch {
    return { ok: true };
  }
  return checkPlanMeterLimit({
    orgId: input.orgId,
    meter: input.meter,
    limitKey: input.limitKey,
    used,
    delta: input.delta,
    plans: input.plans,
    limitsDisabled: input.limitsDisabled,
  });
}

/** Best-effort increment; never throws. */
export async function recordMeterDelta(
  counters: UsageCountersStore,
  orgId: string,
  meter: string,
  delta: number,
  period: string = usagePeriodUtc(),
): Promise<void> {
  if (delta <= 0) return;
  try {
    await counters.increment(orgId, period, meter, delta);
  } catch {
    // metering must not fail the primary call
  }
}
