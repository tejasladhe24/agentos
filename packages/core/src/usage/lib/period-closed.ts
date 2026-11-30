/**
 * Emit `usage.period_closed` for billing settlement (ticket 125).
 * Call from a scheduled job / cron at month rollover — not auto-wired in core.
 */

import { publish } from '@agentos/core/api/events';

import { usagePeriodUtc } from './counters';

export async function publishUsagePeriodClosed(input?: {
  /** Period that just closed (`YYYY-MM`). Defaults to previous UTC month. */
  period?: string;
  orgIds?: string[];
}): Promise<void> {
  const period = input?.period ?? previousUtcMonth();
  await publish('usage.period_closed', {
    period,
    orgIds: input?.orgIds ?? [],
    at: new Date().toISOString(),
  });
}

function previousUtcMonth(at: Date = new Date()): string {
  const d = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() - 1, 1));
  return usagePeriodUtc(d);
}
