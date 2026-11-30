/**
 * Effective extension availability for an org (ticket 124).
 *
 * available = deploymentEnabled
 *   AND (plansDisabled OR in plan OR org.enabledExtensions)
 *   AND NOT in org.disabledExtensions
 */

import type { OrgPlanAssignment, Plan } from './types';

export type EffectiveEnablementInput = {
  extensionId: string;
  /** Ticket 60 deployment toggle (locked builtins are always true). */
  deploymentEnabled: boolean;
  /**
   * When true (`tenancy.orgs: 'single'`), skip plan intersection —
   * deployment enable-state alone decides.
   */
  plansDisabled: boolean;
  plan: Plan | null;
  assignment: OrgPlanAssignment | null;
  /** Builtins / non-toggleable extensions skip plan gates. */
  locked?: boolean;
};

export function isExtensionAvailableForOrg(
  input: EffectiveEnablementInput,
): boolean {
  if (input.locked) return true;
  if (!input.deploymentEnabled) return false;
  if (input.plansDisabled) return true;

  const disabled = input.assignment?.disabledExtensions ?? [];
  if (disabled.includes(input.extensionId)) return false;

  const enabledOverride = input.assignment?.enabledExtensions ?? [];
  if (enabledOverride.includes(input.extensionId)) return true;

  const planExts = input.plan?.extensions ?? [];
  // Empty plan.extensions = allow all (default plan until operators configure).
  if (planExts.length === 0) return true;
  return planExts.includes(input.extensionId);
}

export type ResolvedOrgPlan = {
  plan: Plan;
  assignment: OrgPlanAssignment;
};

/**
 * Resolve plan + assignment for an org. Falls back to default plan shape when
 * nothing is assigned yet (empty extensions = all allowed).
 */
export function mergeOrgPlanView(
  plan: Plan | undefined,
  assignment: OrgPlanAssignment | undefined,
  orgId: string,
  defaultPlan: Plan,
): ResolvedOrgPlan {
  const resolvedPlan = plan ?? defaultPlan;
  const resolvedAssignment: OrgPlanAssignment = assignment ?? {
    orgId,
    planId: resolvedPlan.id,
    updatedAt: resolvedPlan.updatedAt,
  };
  return { plan: resolvedPlan, assignment: resolvedAssignment };
}
