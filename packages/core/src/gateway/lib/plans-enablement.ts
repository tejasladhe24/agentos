/**
 * Plan-aware extension availability for the gateway (ticket 124).
 */

import {
  DEFAULT_PLAN_ID,
  isExtensionAvailableForOrg,
  type PlansStore,
  type Plan,
} from '@agentos/core/plans';
import { isLockedExtension } from './enable-state';
import type { ScannedExtension } from './types';

export type PlansEnablement = {
  /** When true (single-org), skip plan intersection. */
  plansDisabled: boolean;
  isAvailable: (
    extension: ScannedExtension,
    orgId: string | undefined,
  ) => Promise<boolean>;
};

export function createPlansEnablement(
  store: PlansStore | undefined,
  options: { plansDisabled?: boolean } = {},
): PlansEnablement {
  const plansDisabled = options.plansDisabled ?? false;
  const cache = new Map<string, { plan: Plan | null; at: number }>();
  const CACHE_MS = 5_000;

  async function planForOrg(orgId: string): Promise<{
    plan: Plan | null;
    assignment: Awaited<ReturnType<PlansStore['getOrgPlan']>>;
  }> {
    if (!store) return { plan: null, assignment: undefined };
    const assignment = await store.getOrgPlan(orgId);
    const planId = assignment?.planId ?? DEFAULT_PLAN_ID;
    const cached = cache.get(planId);
    const now = Date.now();
    if (cached && now - cached.at < CACHE_MS) {
      return { plan: cached.plan, assignment };
    }
    const plan = (await store.getPlan(planId)) ?? null;
    cache.set(planId, { plan, at: now });
    return { plan, assignment };
  }

  return {
    plansDisabled,
    async isAvailable(extension, orgId) {
      if (isLockedExtension(extension)) return true;
      if (plansDisabled || !store || !orgId) {
        // No org / plans off → do not block on plan (deployment toggle still applies).
        return true;
      }
      try {
        const { plan, assignment } = await planForOrg(orgId);
        return isExtensionAvailableForOrg({
          extensionId: extension.id,
          deploymentEnabled: true, // caller already checked deployment
          plansDisabled: false,
          plan,
          assignment: assignment ?? null,
          locked: false,
        });
      } catch {
        // Fail open on store errors so a plans outage does not take down APIs.
        return true;
      }
    },
  };
}
