import { SEAT_LIMIT_REACHED } from './constants';
import type { PlansStore } from './plans-store';

export type SeatLimitResult =
  | { ok: true }
  | {
      ok: false;
      error: typeof SEAT_LIMIT_REACHED;
      message: string;
      limit: number;
      used: number;
    };

/** Check whether the org can add `delta` members under its plan seat limit. */
export async function checkSeatLimit(
  store: PlansStore,
  orgId: string,
  currentMemberCount: number,
  delta = 1,
): Promise<SeatLimitResult> {
  const assignment = await store.getOrgPlan(orgId);
  const planId = assignment?.planId;
  if (!planId) return { ok: true };
  const plan = await store.getPlan(planId);
  const limit = plan?.limits.seats;
  if (typeof limit !== 'number' || limit <= 0) return { ok: true };
  const next = currentMemberCount + delta;
  if (next <= limit) return { ok: true };
  return {
    ok: false,
    error: SEAT_LIMIT_REACHED,
    message: `Organization seat limit reached (${limit}). Upgrade the plan to add more members.`,
    limit,
    used: currentMemberCount,
  };
}
