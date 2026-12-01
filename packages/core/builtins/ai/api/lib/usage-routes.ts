/**
 * Org + operator usage HTTP surface (tickets 125 / 178).
 */

import { createDbPlansStore } from '@agentos/core/plans';

import {
  METER_AI_ORG_SPEND_CENTS,
  METER_AI_ORG_TOKENS,
  METER_AI_PLATFORM_SPEND_CENTS,
  METER_AI_PLATFORM_TOKENS,
} from './constants';
import {
  getOrgUsage,
  usagePeriodUtc,
  type UsageCounter,
  type UsageCountersStore,
} from './usage-meter';

export type UsageRoutesContext = {
  counters: UsageCountersStore;
  resolveOrgId: (request: Request) => Promise<string | undefined>;
  checkSystemAdmin: (request: Request) => Promise<boolean>;
  checkOrgAdmin: (request: Request) => Promise<boolean>;
  limitsDisabled?: boolean;
};

function json(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  if (!headers.has('content-type')) {
    headers.set('content-type', 'application/json; charset=utf-8');
  }
  return new Response(JSON.stringify(data), { ...init, headers });
}

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function summarize(rows: UsageCounter[]) {
  const platformTokens =
    rows.find((r) => r.meter === METER_AI_PLATFORM_TOKENS)?.value ?? 0;
  const orgTokens =
    rows.find((r) => r.meter === METER_AI_ORG_TOKENS)?.value ?? 0;
  const platformSpendCents =
    rows.find((r) => r.meter === METER_AI_PLATFORM_SPEND_CENTS)?.value ?? 0;
  const orgSpendCents =
    rows.find((r) => r.meter === METER_AI_ORG_SPEND_CENTS)?.value ?? 0;
  return {
    platformTokens,
    orgTokens,
    platformSpendCents,
    orgSpendCents,
    meters: rows,
  };
}

/**
 * Handle `/usage` and `/usage/export` — returns null when path is unrelated.
 */
export async function handleUsageRoutes(
  ctx: UsageRoutesContext,
  request: Request,
): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  if (method === 'GET' && path === '/usage') {
    const orgId = await ctx.resolveOrgId(request);
    if (!orgId) return json({ error: 'unauthenticated' }, { status: 401 });
    const isAdmin =
      (await ctx.checkOrgAdmin(request)) ||
      (await ctx.checkSystemAdmin(request));
    if (!isAdmin) return json({ error: 'forbidden' }, { status: 403 });

    const period = url.searchParams.get('period') || usagePeriodUtc();
    const rows = await getOrgUsage(ctx.counters, orgId, period);
    let limit: number | undefined;
    try {
      const plans = createDbPlansStore();
      const assignment = await plans.getOrgPlan(orgId);
      const plan = assignment
        ? await plans.getPlan(assignment.planId)
        : undefined;
      limit = plan?.limits.aiSpendCentsPerMonth;
    } catch {
      // ignore
    }

    return json({
      orgId,
      period,
      limitsDisabled: ctx.limitsDisabled === true,
      limit: typeof limit === 'number' ? limit : null,
      ...summarize(rows),
    });
  }

  if (method === 'GET' && path === '/usage/all') {
    const ok = await ctx.checkSystemAdmin(request);
    if (!ok) return json({ error: 'forbidden' }, { status: 403 });
    const period = url.searchParams.get('period') || usagePeriodUtc();
    const plans = createDbPlansStore();
    const assignments = await plans.listOrgPlans();
    const orgs = await Promise.all(
      assignments.map(async (a) => {
        const rows = await getOrgUsage(ctx.counters, a.orgId, period);
        const plan = await plans.getPlan(a.planId);
        return {
          orgId: a.orgId,
          planId: a.planId,
          limit: plan?.limits.aiSpendCentsPerMonth ?? null,
          ...summarize(rows),
        };
      }),
    );
    return json({
      period,
      limitsDisabled: ctx.limitsDisabled === true,
      orgs,
    });
  }

  if (method === 'GET' && path === '/usage/export') {
    const ok = await ctx.checkSystemAdmin(request);
    if (!ok) return json({ error: 'forbidden' }, { status: 403 });
    const period = url.searchParams.get('period') || usagePeriodUtc();
    const plans = createDbPlansStore();
    const assignments = await plans.listOrgPlans();
    const lines = [
      'orgId,planId,period,platformSpendCents,orgSpendCents,platformTokens,orgTokens,aiSpendCentsPerMonth',
    ];
    for (const a of assignments) {
      const rows = await getOrgUsage(ctx.counters, a.orgId, period);
      const plan = await plans.getPlan(a.planId);
      const summary = summarize(rows);
      lines.push(
        [
          csvEscape(a.orgId),
          csvEscape(a.planId),
          csvEscape(period),
          String(summary.platformSpendCents),
          String(summary.orgSpendCents),
          String(summary.platformTokens),
          String(summary.orgTokens),
          plan?.limits.aiSpendCentsPerMonth != null
            ? String(plan.limits.aiSpendCentsPerMonth)
            : '',
        ].join(','),
      );
    }
    return new Response(`${lines.join('\n')}\n`, {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="usage-${period}.csv"`,
      },
    });
  }

  return null;
}
