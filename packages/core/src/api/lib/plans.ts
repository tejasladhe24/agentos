/**
 * @agentos/core/api/plans — HTTP client for builtin `plans` (ticket 124).
 */

import { getJson, jsonFetch, resolveExtApiBase, type EnvMap } from './http';

export function resolvePlansApiBase(env: EnvMap = Bun.env): string {
  return resolveExtApiBase('plans', 'AGENT_OS_PLANS_API_BASE', env);
}

export type PlanLimits = {
  seats?: number;
  storageBytes?: number;
  /** Monthly platform AI credit in USD cents (ticket 178). */
  aiSpendCentsPerMonth?: number;
  emailPerMonth?: number;
  smsPerMonth?: number;
};

export type Plan = {
  id: string;
  name: string;
  extensions: string[];
  limits: PlanLimits;
  archived?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type OrgPlanAssignment = {
  orgId: string;
  planId: string;
  enabledExtensions?: string[];
  disabledExtensions?: string[];
  updatedAt: string;
};

export async function listPlans(
  env?: EnvMap,
): Promise<{ plans: Plan[]; defaultPlanId: string; plansDisabled: boolean }> {
  const base = resolvePlansApiBase(env ?? Bun.env);
  return getJson(`${base}/plans`, 'plans list');
}

export async function getMyPlan(env?: EnvMap): Promise<{
  orgId: string;
  assignment: OrgPlanAssignment;
  plan: Plan;
  plansDisabled: boolean;
}> {
  const base = resolvePlansApiBase(env ?? Bun.env);
  return getJson(`${base}/me`, 'plans me');
}

export async function getPlanComparison(env?: EnvMap): Promise<{
  orgId: string;
  currentPlanId: string;
  plansDisabled: boolean;
  plans: Plan[];
  usage: {
    seatsUsed: number;
    storageBytesUsed: number;
    aiSpendCentsUsed: number;
    period: string;
  };
}> {
  const base = resolvePlansApiBase(env ?? Bun.env);
  return getJson(`${base}/comparison`, 'plans comparison');
}

export async function createPlan(
  input: {
    id?: string;
    name: string;
    extensions?: string[];
    limits?: PlanLimits;
  },
  env?: EnvMap,
): Promise<Plan> {
  const base = resolvePlansApiBase(env ?? Bun.env);
  return jsonFetch(
    `${base}/plans`,
    { method: 'POST', body: input },
    'plans create',
  );
}

export async function updatePlan(
  id: string,
  input: {
    name?: string;
    extensions?: string[];
    limits?: PlanLimits;
    archived?: boolean;
  },
  env?: EnvMap,
): Promise<Plan> {
  const base = resolvePlansApiBase(env ?? Bun.env);
  return jsonFetch(
    `${base}/plans/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: input },
    'plans update',
  );
}

export async function assignOrgPlan(
  orgId: string,
  input: {
    planId: string;
    enabledExtensions?: string[];
    disabledExtensions?: string[];
  },
  env?: EnvMap,
): Promise<OrgPlanAssignment> {
  const base = resolvePlansApiBase(env ?? Bun.env);
  return jsonFetch(
    `${base}/orgs/${encodeURIComponent(orgId)}/plan`,
    { method: 'PUT', body: input },
    'plans assign',
  );
}

export async function listOrgPlans(
  env?: EnvMap,
): Promise<{ assignments: OrgPlanAssignment[] }> {
  const base = resolvePlansApiBase(env ?? Bun.env);
  return getJson(`${base}/org-plans`, 'plans org-plans');
}
