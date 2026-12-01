/**
 * Durable per-org AI usage counters (ticket 125 foundation).
 * Limits / billing UI land in 124+125; this only increments and reads.
 */

import { dbStore, resolveDbStoreApiBase } from '@agentos/core/api/store';

import {
  METER_AI_ORG_SPEND_CENTS,
  METER_AI_ORG_TOKENS,
  METER_AI_PLATFORM_SPEND_CENTS,
  METER_AI_PLATFORM_TOKENS,
  USAGE_COUNTERS_COLLECTION,
} from './constants';
import { usageSpendCents } from './model-pricing';
import type { AiUsageEvent, AiUsageRecorder } from './usage-attribution';

type EnvMap = Record<string, string | undefined>;

export type UsageCounter = {
  id: string;
  orgId: string;
  period: string;
  meter: string;
  value: number;
  updatedAt: string;
};

export type UsageCountersStore = {
  increment: (
    orgId: string,
    period: string,
    meter: string,
    delta: number,
  ) => Promise<number>;
  list: (orgId: string, period: string) => Promise<UsageCounter[]>;
};

/** UTC calendar month `YYYY-MM` (plan periods for ticket 125). */
export function usagePeriodUtc(at: Date = new Date()): string {
  const y = at.getUTCFullYear();
  const m = String(at.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function usageCounterDocId(period: string, meter: string): string {
  return `${period}::${meter}`;
}

/**
 * Billable units for one AI call. Language/chat use token totals; image and
 * embed count as 1 unit when the provider did not return tokens.
 */
export function usageUnits(event: AiUsageEvent): number {
  const input = event.inputTokens ?? 0;
  const output = event.outputTokens ?? 0;
  const sum = input + output;
  if (sum > 0) return sum;
  if (event.operation === 'generate-image' || event.operation === 'embed') {
    return 1;
  }
  return 0;
}

export function meterForSource(
  source: AiUsageEvent['source'],
): typeof METER_AI_PLATFORM_TOKENS | typeof METER_AI_ORG_TOKENS {
  return source === 'org' ? METER_AI_ORG_TOKENS : METER_AI_PLATFORM_TOKENS;
}

export function spendMeterForSource(
  source: AiUsageEvent['source'],
): typeof METER_AI_PLATFORM_SPEND_CENTS | typeof METER_AI_ORG_SPEND_CENTS {
  return source === 'org'
    ? METER_AI_ORG_SPEND_CENTS
    : METER_AI_PLATFORM_SPEND_CENTS;
}

export function createMemoryUsageCountersStore(): UsageCountersStore {
  const byOrg = new Map<string, Map<string, UsageCounter>>();

  return {
    async increment(orgId, period, meter, delta) {
      if (delta <= 0) {
        const existing = byOrg
          .get(orgId)
          ?.get(usageCounterDocId(period, meter));
        return existing?.value ?? 0;
      }
      let orgMap = byOrg.get(orgId);
      if (!orgMap) {
        orgMap = new Map();
        byOrg.set(orgId, orgMap);
      }
      const id = usageCounterDocId(period, meter);
      const prev = orgMap.get(id);
      const next: UsageCounter = {
        id,
        orgId,
        period,
        meter,
        value: (prev?.value ?? 0) + delta,
        updatedAt: new Date().toISOString(),
      };
      orgMap.set(id, next);
      return next.value;
    },

    async list(orgId, period) {
      const orgMap = byOrg.get(orgId);
      if (!orgMap) return [];
      return [...orgMap.values()]
        .filter((row) => row.period === period)
        .sort((a, b) => a.meter.localeCompare(b.meter));
    },
  };
}

function parseCounter(
  orgId: string,
  id: string,
  data: Record<string, unknown>,
): UsageCounter | null {
  const period = typeof data.period === 'string' ? data.period : '';
  const meter = typeof data.meter === 'string' ? data.meter : '';
  const value = typeof data.value === 'number' ? data.value : NaN;
  if (!period || !meter || !Number.isFinite(value)) return null;
  return {
    id: typeof data.id === 'string' ? data.id : id,
    orgId,
    period,
    meter,
    value,
    updatedAt:
      typeof data.updatedAt === 'string'
        ? data.updatedAt
        : new Date(0).toISOString(),
  };
}

/** db-store backed counters; org scoped via peer `X-AgentOS-Org-Id`. */
export function createDbUsageCountersStore(
  env: EnvMap = Bun.env,
): UsageCountersStore {
  const apiBase = resolveDbStoreApiBase(env);

  return {
    async increment(orgId, period, meter, delta) {
      if (delta <= 0) {
        const rows = await this.list(orgId, period);
        return rows.find((r) => r.meter === meter)?.value ?? 0;
      }
      const col = dbStore.collection(USAGE_COUNTERS_COLLECTION, {
        apiBase,
        orgId,
      });
      const id = usageCounterDocId(period, meter);
      const existing = await col.query({ where: { id }, limit: 1 });
      const prev = existing.items[0];
      const prevValue =
        prev && typeof prev.data.value === 'number' ? prev.data.value : 0;
      const nextValue = prevValue + delta;
      const updatedAt = new Date().toISOString();
      const data = { id, period, meter, value: nextValue, updatedAt };
      if (prev) {
        await col.update({ id, data, merge: false });
      } else {
        try {
          await col.insert({ id, data });
        } catch {
          // Concurrent first write — retry as update.
          await col.update({ id, data, merge: false });
        }
      }
      return nextValue;
    },

    async list(orgId, period) {
      const col = dbStore.collection(USAGE_COUNTERS_COLLECTION, {
        apiBase,
        orgId,
      });
      const result = await col.query({
        where: { period },
        sort: { meter: 'asc' },
        limit: 100,
      });
      return result.items
        .map((row) => parseCounter(orgId, row.id, row.data ?? {}))
        .filter((row): row is UsageCounter => row !== null);
    },
  };
}

/**
 * Read helpers for ticket 125 usage views (no HTTP surface yet).
 */
export async function getOrgUsage(
  store: UsageCountersStore,
  orgId: string,
  period: string = usagePeriodUtc(),
): Promise<UsageCounter[]> {
  return store.list(orgId, period);
}

/**
 * Increment durable counters for real-provider, org-attributed calls.
 * Never throws to the AI path — best-effort like audit.
 */
export function createMeterUsageRecorder(
  store: UsageCountersStore,
  options: { period?: () => string } = {},
): AiUsageRecorder {
  const periodOf = options.period ?? usagePeriodUtc;
  return async (event) => {
    if (!event.orgId || event.provider === 'mock') return;
    const units = usageUnits(event);
    const cents = usageSpendCents(event);
    if (units <= 0 && cents <= 0) return;
    const period = periodOf();
    try {
      if (units > 0) {
        await store.increment(
          event.orgId,
          period,
          meterForSource(event.source),
          units,
        );
      }
      if (cents > 0) {
        await store.increment(
          event.orgId,
          period,
          spendMeterForSource(event.source),
          cents,
        );
      }
    } catch {
      // metering must never fail the AI call
    }
  };
}
