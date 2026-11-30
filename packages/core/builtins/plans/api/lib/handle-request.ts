import {
  assignDefaultPlanToOrg,
  DEFAULT_PLAN_ID,
  type PlansStore,
  type PlanLimits,
} from '@agentos/core/plans';

export type PlansHandlerContext = {
  store: PlansStore;
  /** When true, mutation routes stay available but UI should hide (single-org). */
  plansDisabled: boolean;
  checkSystemAdmin?: (request: Request) => Promise<boolean>;
  checkOrgAdmin?: (request: Request) => Promise<{
    ok: boolean;
    orgId?: string;
  }>;
  resolveOrgId?: (request: Request) => Promise<string | undefined>;
};

function json(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  if (!headers.has('content-type')) {
    headers.set('content-type', 'application/json; charset=utf-8');
  }
  return new Response(JSON.stringify(data), { ...init, headers });
}

async function readJson(
  request: Request,
): Promise<Record<string, unknown> | null> {
  try {
    const body = (await request.json()) as unknown;
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

function parseLimits(raw: unknown): PlanLimits | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const limits: PlanLimits = {};
  if (typeof o.seats === 'number') limits.seats = o.seats;
  if (typeof o.storageBytes === 'number') limits.storageBytes = o.storageBytes;
  if (typeof o.aiTokensPerMonth === 'number') {
    limits.aiTokensPerMonth = o.aiTokensPerMonth;
  }
  if (typeof o.emailPerMonth === 'number')
    limits.emailPerMonth = o.emailPerMonth;
  if (typeof o.smsPerMonth === 'number') limits.smsPerMonth = o.smsPerMonth;
  return limits;
}

export async function handlePlansRequest(
  ctx: PlansHandlerContext,
  request: Request,
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  if (method === 'GET' && path === '/health') {
    return json({ ok: true, plansDisabled: ctx.plansDisabled });
  }

  // Seed default on first touch
  await ctx.store.ensureDefaultPlan();

  if (method === 'GET' && path === '/plans') {
    const includeArchived = url.searchParams.get('includeArchived') === 'true';
    return json({
      plans: await ctx.store.listPlans({ includeArchived }),
      defaultPlanId: DEFAULT_PLAN_ID,
      plansDisabled: ctx.plansDisabled,
    });
  }

  if (method === 'GET' && path === '/me') {
    const orgId =
      (await ctx.resolveOrgId?.(request)) ||
      (await ctx.checkOrgAdmin?.(request))?.orgId;
    if (!orgId) return json({ error: 'unauthenticated' }, { status: 401 });
    const assignment = await ctx.store.getOrgPlan(orgId);
    const planId = assignment?.planId ?? DEFAULT_PLAN_ID;
    const plan = await ctx.store.getPlan(planId);
    return json({
      orgId,
      assignment: assignment ?? {
        orgId,
        planId: DEFAULT_PLAN_ID,
        updatedAt: new Date().toISOString(),
      },
      plan: plan ?? (await ctx.store.ensureDefaultPlan()),
      plansDisabled: ctx.plansDisabled,
    });
  }

  if (method === 'GET' && path === '/org-plans') {
    const ok = await ctx.checkSystemAdmin?.(request);
    if (!ok) return json({ error: 'forbidden' }, { status: 403 });
    return json({ assignments: await ctx.store.listOrgPlans() });
  }

  if (method === 'POST' && path === '/plans') {
    const ok = await ctx.checkSystemAdmin?.(request);
    if (!ok) return json({ error: 'forbidden' }, { status: 403 });
    const body = await readJson(request);
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    if (!name) return json({ error: 'name required' }, { status: 400 });
    try {
      const plan = await ctx.store.createPlan({
        id: typeof body?.id === 'string' ? body.id : undefined,
        name,
        extensions: Array.isArray(body?.extensions)
          ? body.extensions.filter((x): x is string => typeof x === 'string')
          : [],
        limits: parseLimits(body?.limits) ?? {},
      });
      return json(plan, { status: 201 });
    } catch (error) {
      return json(
        { error: error instanceof Error ? error.message : String(error) },
        { status: 400 },
      );
    }
  }

  const planMatch = path.match(/^\/plans\/([^/]+)$/);
  if (planMatch && method === 'PATCH') {
    const ok = await ctx.checkSystemAdmin?.(request);
    if (!ok) return json({ error: 'forbidden' }, { status: 403 });
    const id = decodeURIComponent(planMatch[1]!);
    const body = await readJson(request);
    try {
      const plan = await ctx.store.updatePlan(id, {
        ...(typeof body?.name === 'string' ? { name: body.name } : {}),
        ...(Array.isArray(body?.extensions)
          ? {
              extensions: body.extensions.filter(
                (x): x is string => typeof x === 'string',
              ),
            }
          : {}),
        ...(body?.limits !== undefined
          ? { limits: parseLimits(body.limits) ?? {} }
          : {}),
        ...(typeof body?.archived === 'boolean'
          ? { archived: body.archived }
          : {}),
      });
      return json(plan);
    } catch (error) {
      return json(
        { error: error instanceof Error ? error.message : String(error) },
        { status: 400 },
      );
    }
  }

  const assignMatch = path.match(/^\/orgs\/([^/]+)\/plan$/);
  if (assignMatch && method === 'PUT') {
    const ok = await ctx.checkSystemAdmin?.(request);
    if (!ok) return json({ error: 'forbidden' }, { status: 403 });
    const orgId = decodeURIComponent(assignMatch[1]!);
    const body = await readJson(request);
    const planId =
      typeof body?.planId === 'string' ? body.planId.trim() : DEFAULT_PLAN_ID;
    const plan = await ctx.store.getPlan(planId);
    if (!plan) return json({ error: 'plan not found' }, { status: 404 });
    const assignment = await ctx.store.assignOrgPlan(orgId, {
      planId,
      enabledExtensions: Array.isArray(body?.enabledExtensions)
        ? body.enabledExtensions.filter(
            (x): x is string => typeof x === 'string',
          )
        : undefined,
      disabledExtensions: Array.isArray(body?.disabledExtensions)
        ? body.disabledExtensions.filter(
            (x): x is string => typeof x === 'string',
          )
        : undefined,
    });
    return json(assignment);
  }

  if (method === 'POST' && path === '/orgs/ensure-default') {
    // Internal/auth hook: assign default plan to a new org.
    const body = await readJson(request);
    const orgId = typeof body?.orgId === 'string' ? body.orgId.trim() : '';
    if (!orgId) return json({ error: 'orgId required' }, { status: 400 });
    await assignDefaultPlanToOrg(ctx.store, orgId);
    return json({ ok: true, orgId });
  }

  return json({ error: 'not found' }, { status: 404 });
}
