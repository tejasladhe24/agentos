/**
 * Plan-backed platform AI usage gate (tickets 125 / 178).
 */

import { notify } from '@agentos/core/api/notifications';
import { publish } from '@agentos/core/api/events';
import { createDbPlansStore, type PlansStore } from '@agentos/core/plans';
import { loadAgentosConfig } from '@agentos/core/config';

import { METER_AI_PLATFORM_SPEND_CENTS } from './constants';
import {
  USAGE_LIMIT_REACHED_MESSAGE,
  type AiUsageGate,
  type AiUsageGateResult,
} from './usage-attribution';
import {
  getOrgUsage,
  usagePeriodUtc,
  type UsageCountersStore,
} from './usage-meter';

export const SOFT_LIMIT_RATIO = 0.8;
export const SOFT_WARN_METER = 'ai.platform.soft_warned';

export type PlanUsageGateOptions = {
  counters: UsageCountersStore;
  plans?: PlansStore;
  /** When true (`tenancy.orgs === 'single'`), meter but do not enforce. */
  limitsDisabled?: boolean;
  softLimitRatio?: number;
  period?: () => string;
  notifySoftLimit?: (input: {
    orgId: string;
    used: number;
    limit: number;
    period: string;
  }) => Promise<void>;
  onLimitReached?: (input: {
    orgId: string;
    used: number;
    limit: number;
    meter: string;
  }) => Promise<void>;
};

export async function resolveAiLimitsDisabled(
  cwd: string = process.cwd(),
): Promise<boolean> {
  try {
    const config = await loadAgentosConfig(cwd);
    return config.tenancy.orgs === 'single';
  } catch {
    return false;
  }
}

function formatUsdCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export async function defaultSoftLimitNotify(input: {
  orgId: string;
  used: number;
  limit: number;
  period: string;
}): Promise<void> {
  try {
    await notify(
      {
        channel: 'in_app',
        type: 'warning',
        extensionId: 'ai',
        orgId: input.orgId,
        message: `Platform AI usage is at ${Math.round((input.used / input.limit) * 100)}% of this month's plan credit (${formatUsdCents(input.used)} / ${formatUsdCents(input.limit)} for ${input.period}). Add an org AI key or upgrade the plan.`,
      },
      undefined,
      { orgId: input.orgId },
    );
  } catch {
    // soft warn must not break AI
  }
}

export async function defaultLimitReachedEvent(input: {
  orgId: string;
  used: number;
  limit: number;
  meter: string;
}): Promise<void> {
  try {
    await publish('usage.limit_reached', {
      orgId: input.orgId,
      meter: input.meter,
      used: input.used,
      limit: input.limit,
      at: new Date().toISOString(),
    });
  } catch {
    // billing hook is best-effort
  }
}

/**
 * Gate platform AI against `plan.limits.aiSpendCentsPerMonth` for the UTC month.
 * BYOK is never checked here (caller skips when source !== platform).
 */
export function createPlanUsageGate(
  options: PlanUsageGateOptions,
): AiUsageGate {
  const plans = options.plans ?? createDbPlansStore();
  const periodOf = options.period ?? usagePeriodUtc;
  const ratio = options.softLimitRatio ?? SOFT_LIMIT_RATIO;
  const notifySoft = options.notifySoftLimit ?? defaultSoftLimitNotify;
  const onLimit = options.onLimitReached ?? defaultLimitReachedEvent;

  return async (input): Promise<AiUsageGateResult> => {
    if (options.limitsDisabled) return { ok: true };

    const period = periodOf();
    let limit: number | undefined;
    try {
      const assignment = await plans.getOrgPlan(input.orgId);
      const plan = assignment
        ? await plans.getPlan(assignment.planId)
        : undefined;
      limit = plan?.limits.aiSpendCentsPerMonth;
    } catch {
      return { ok: true };
    }

    if (typeof limit !== 'number' || limit <= 0) return { ok: true };

    let used = 0;
    try {
      const rows = await getOrgUsage(options.counters, input.orgId, period);
      used =
        rows.find((r) => r.meter === METER_AI_PLATFORM_SPEND_CENTS)?.value ?? 0;
    } catch {
      return { ok: true };
    }

    if (used >= limit) {
      void onLimit({
        orgId: input.orgId,
        used,
        limit,
        meter: METER_AI_PLATFORM_SPEND_CENTS,
      });
      return {
        ok: false,
        error: 'usage_limit_reached',
        message: USAGE_LIMIT_REACHED_MESSAGE,
        meter: METER_AI_PLATFORM_SPEND_CENTS,
        limit,
        used,
      };
    }

    // Soft warning once per period when crossing the threshold.
    if (used >= Math.floor(limit * ratio)) {
      try {
        const warned = await options.counters.list(input.orgId, period);
        const already = warned.find((r) => r.meter === SOFT_WARN_METER);
        if (!already || already.value < 1) {
          await options.counters.increment(
            input.orgId,
            period,
            SOFT_WARN_METER,
            1,
          );
          void notifySoft({
            orgId: input.orgId,
            used,
            limit,
            period,
          });
        }
      } catch {
        // ignore soft-warn failures
      }
    }

    return { ok: true };
  };
}
