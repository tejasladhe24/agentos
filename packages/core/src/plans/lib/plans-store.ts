/**
 * Plans + org assignment over db-store platform collections (ticket 124).
 */

import { dbStore, resolveDbStoreApiBase } from '@agentos/core/api/store';

import {
  DEFAULT_PLAN_ID,
  DEFAULT_PLAN_NAME,
  ORG_PLANS_COLLECTION,
  PLANS_COLLECTION,
} from './constants';
import type {
  CreatePlanInput,
  OrgPlanAssignment,
  Plan,
  PlanLimits,
  UpdatePlanInput,
} from './types';

type EnvMap = Record<string, string | undefined>;

export type PlansStore = {
  ensureDefaultPlan: () => Promise<Plan>;
  listPlans: (opts?: { includeArchived?: boolean }) => Promise<Plan[]>;
  getPlan: (id: string) => Promise<Plan | undefined>;
  createPlan: (input: CreatePlanInput) => Promise<Plan>;
  updatePlan: (id: string, input: UpdatePlanInput) => Promise<Plan>;
  getOrgPlan: (orgId: string) => Promise<OrgPlanAssignment | undefined>;
  assignOrgPlan: (
    orgId: string,
    input: {
      planId: string;
      enabledExtensions?: string[];
      disabledExtensions?: string[];
    },
  ) => Promise<OrgPlanAssignment>;
  listOrgPlans: () => Promise<OrgPlanAssignment[]>;
};

function nowIso(): string {
  return new Date().toISOString();
}

function parseLimits(raw: unknown): PlanLimits {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const o = raw as Record<string, unknown>;
  const limits: PlanLimits = {};
  if (typeof o.seats === 'number') limits.seats = o.seats;
  if (typeof o.storageBytes === 'number') limits.storageBytes = o.storageBytes;
  if (typeof o.aiSpendCentsPerMonth === 'number') {
    limits.aiSpendCentsPerMonth = o.aiSpendCentsPerMonth;
  }
  // Legacy token quota (pre-178): drop on read; do not invent a cents mapping.
  if (typeof o.emailPerMonth === 'number')
    limits.emailPerMonth = o.emailPerMonth;
  if (typeof o.smsPerMonth === 'number') limits.smsPerMonth = o.smsPerMonth;
  return limits;
}

function parsePlan(id: string, data: Record<string, unknown>): Plan | null {
  const name = typeof data.name === 'string' ? data.name : '';
  if (!name) return null;
  const extensions = Array.isArray(data.extensions)
    ? data.extensions.filter((x): x is string => typeof x === 'string')
    : [];
  return {
    id: typeof data.id === 'string' ? data.id : id,
    name,
    extensions,
    limits: parseLimits(data.limits),
    ...(data.archived === true ? { archived: true } : {}),
    createdAt:
      typeof data.createdAt === 'string'
        ? data.createdAt
        : new Date(0).toISOString(),
    updatedAt:
      typeof data.updatedAt === 'string'
        ? data.updatedAt
        : new Date(0).toISOString(),
  };
}

function parseOrgPlan(
  orgId: string,
  data: Record<string, unknown>,
): OrgPlanAssignment | null {
  const planId = typeof data.planId === 'string' ? data.planId : '';
  if (!planId) return null;
  const assignment: OrgPlanAssignment = {
    orgId: typeof data.orgId === 'string' ? data.orgId : orgId,
    planId,
    updatedAt:
      typeof data.updatedAt === 'string'
        ? data.updatedAt
        : new Date(0).toISOString(),
  };
  if (Array.isArray(data.enabledExtensions)) {
    assignment.enabledExtensions = data.enabledExtensions.filter(
      (x): x is string => typeof x === 'string',
    );
  }
  if (Array.isArray(data.disabledExtensions)) {
    assignment.disabledExtensions = data.disabledExtensions.filter(
      (x): x is string => typeof x === 'string',
    );
  }
  return assignment;
}

export function createMemoryPlansStore(): PlansStore {
  const plans = new Map<string, Plan>();
  const orgPlans = new Map<string, OrgPlanAssignment>();

  const store: PlansStore = {
    async ensureDefaultPlan() {
      const existing = plans.get(DEFAULT_PLAN_ID);
      if (existing) return existing;
      const at = nowIso();
      const plan: Plan = {
        id: DEFAULT_PLAN_ID,
        name: DEFAULT_PLAN_NAME,
        extensions: [],
        limits: {},
        createdAt: at,
        updatedAt: at,
      };
      plans.set(plan.id, plan);
      return plan;
    },

    async listPlans(opts) {
      const all = [...plans.values()];
      if (opts?.includeArchived)
        return all.sort((a, b) => a.name.localeCompare(b.name));
      return all
        .filter((p) => !p.archived)
        .sort((a, b) => a.name.localeCompare(b.name));
    },

    async getPlan(id) {
      return plans.get(id);
    },

    async createPlan(input) {
      const id = (input.id?.trim() || crypto.randomUUID()).trim();
      if (plans.has(id)) throw new Error(`plan already exists: ${id}`);
      const at = nowIso();
      const plan: Plan = {
        id,
        name: input.name.trim(),
        extensions: input.extensions ?? [],
        limits: input.limits ?? {},
        createdAt: at,
        updatedAt: at,
      };
      if (!plan.name) throw new Error('plan name required');
      plans.set(id, plan);
      return plan;
    },

    async updatePlan(id, input) {
      const prev = plans.get(id);
      if (!prev) throw new Error(`plan not found: ${id}`);
      const next: Plan = {
        ...prev,
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.extensions !== undefined
          ? { extensions: input.extensions }
          : {}),
        ...(input.limits !== undefined ? { limits: input.limits } : {}),
        ...(input.archived !== undefined ? { archived: input.archived } : {}),
        updatedAt: nowIso(),
      };
      if (!next.name) throw new Error('plan name required');
      plans.set(id, next);
      return next;
    },

    async getOrgPlan(orgId) {
      return orgPlans.get(orgId);
    },

    async assignOrgPlan(orgId, input) {
      const assignment: OrgPlanAssignment = {
        orgId,
        planId: input.planId,
        updatedAt: nowIso(),
        ...(input.enabledExtensions
          ? { enabledExtensions: input.enabledExtensions }
          : {}),
        ...(input.disabledExtensions
          ? { disabledExtensions: input.disabledExtensions }
          : {}),
      };
      orgPlans.set(orgId, assignment);
      return assignment;
    },

    async listOrgPlans() {
      return [...orgPlans.values()].sort((a, b) =>
        a.orgId.localeCompare(b.orgId),
      );
    },
  };

  return store;
}

export function createDbPlansStore(env: EnvMap = Bun.env): PlansStore {
  const apiBase = resolveDbStoreApiBase(env);
  const plansCol = () => dbStore.collection(PLANS_COLLECTION, { apiBase });
  const orgCol = () => dbStore.collection(ORG_PLANS_COLLECTION, { apiBase });

  const store: PlansStore = {
    async ensureDefaultPlan() {
      const existing = await store.getPlan(DEFAULT_PLAN_ID);
      if (existing) return existing;
      try {
        return await store.createPlan({
          id: DEFAULT_PLAN_ID,
          name: DEFAULT_PLAN_NAME,
          extensions: [],
          limits: {},
        });
      } catch {
        const again = await store.getPlan(DEFAULT_PLAN_ID);
        if (again) return again;
        throw new Error('failed to seed default plan');
      }
    },

    async listPlans(opts) {
      const result = await plansCol().query({
        sort: { name: 'asc' },
        limit: 500,
      });
      const plans = result.items
        .map((row) => parsePlan(row.id, row.data ?? {}))
        .filter((p): p is Plan => p !== null);
      if (opts?.includeArchived) return plans;
      return plans.filter((p) => !p.archived);
    },

    async getPlan(id) {
      const result = await plansCol().query({ where: { id }, limit: 1 });
      const row = result.items[0];
      if (!row) return undefined;
      return parsePlan(row.id, row.data ?? {}) ?? undefined;
    },

    async createPlan(input) {
      const id = (input.id?.trim() || crypto.randomUUID()).trim();
      const at = nowIso();
      const plan: Plan = {
        id,
        name: input.name.trim(),
        extensions: input.extensions ?? [],
        limits: input.limits ?? {},
        createdAt: at,
        updatedAt: at,
      };
      if (!plan.name) throw new Error('plan name required');
      await plansCol().insert({ id, data: plan });
      return plan;
    },

    async updatePlan(id, input) {
      const prev = await store.getPlan(id);
      if (!prev) throw new Error(`plan not found: ${id}`);
      const next: Plan = {
        ...prev,
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.extensions !== undefined
          ? { extensions: input.extensions }
          : {}),
        ...(input.limits !== undefined ? { limits: input.limits } : {}),
        ...(input.archived !== undefined
          ? input.archived
            ? { archived: true }
            : { archived: undefined }
          : {}),
        updatedAt: nowIso(),
      };
      if (!next.name) throw new Error('plan name required');
      const data: Record<string, unknown> = { ...next };
      if (!next.archived) delete data.archived;
      await plansCol().update({ id, data, merge: false });
      return next;
    },

    async getOrgPlan(orgId) {
      const result = await orgCol().query({ where: { id: orgId }, limit: 1 });
      const row = result.items[0];
      if (!row) return undefined;
      return parseOrgPlan(orgId, row.data ?? {}) ?? undefined;
    },

    async assignOrgPlan(orgId, input) {
      const assignment: OrgPlanAssignment = {
        orgId,
        planId: input.planId,
        updatedAt: nowIso(),
        ...(input.enabledExtensions
          ? { enabledExtensions: input.enabledExtensions }
          : {}),
        ...(input.disabledExtensions
          ? { disabledExtensions: input.disabledExtensions }
          : {}),
      };
      const existing = await store.getOrgPlan(orgId);
      if (existing) {
        await orgCol().update({ id: orgId, data: assignment, merge: false });
      } else {
        await orgCol().insert({ id: orgId, data: assignment });
      }
      return assignment;
    },

    async listOrgPlans() {
      const result = await orgCol().query({ limit: 2000 });
      return result.items
        .map((row) => parseOrgPlan(row.id, row.data ?? {}))
        .filter((a): a is OrgPlanAssignment => a !== null)
        .sort((a, b) => a.orgId.localeCompare(b.orgId));
    },
  };

  return store;
}

/** Assign default plan to a new org (best-effort; never fails org create). */
export async function assignDefaultPlanToOrg(
  store: PlansStore,
  orgId: string,
): Promise<void> {
  try {
    await store.ensureDefaultPlan();
    const existing = await store.getOrgPlan(orgId);
    if (existing) return;
    await store.assignOrgPlan(orgId, { planId: DEFAULT_PLAN_ID });
  } catch {
    // plan assignment must not block org creation
  }
}
