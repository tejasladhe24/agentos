import { cancelRun, type SchedulerDeps, tickScheduler } from './scheduler';
import type { FunctionDefinition } from './types';

export type FunctionsHandlerDeps = {
  scheduler: SchedulerDeps;
  definitions: () => FunctionDefinition[];
  authenticateService?: (request: Request) => boolean;
};

function json(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  if (!headers.has('content-type')) {
    headers.set('content-type', 'application/json; charset=utf-8');
  }
  return new Response(JSON.stringify(data), { ...init, headers });
}

function unauthorized(): Response {
  return json({ error: 'unauthorized' }, { status: 401 });
}

async function requireService(
  deps: FunctionsHandlerDeps,
  request: Request,
): Promise<boolean> {
  if (!deps.authenticateService) return true;
  return deps.authenticateService(request);
}

/**
 * Bun router for `/api/ext/functions/*`.
 */
export async function handleFunctionsRequest(
  deps: FunctionsHandlerDeps,
  request: Request,
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  if (method === 'GET' && path === '/health') {
    return json({ ok: true, backend: 'db-store' });
  }

  if (method === 'POST' && path === '/tick') {
    if (!(await requireService(deps, request))) return unauthorized();
    await tickScheduler(deps.scheduler);
    return json({ ok: true });
  }

  if (method === 'GET' && path === '/definitions') {
    return json({ definitions: deps.definitions() });
  }

  if (method === 'GET' && path === '/runs') {
    const status = url.searchParams.get('status') ?? undefined;
    const functionId = url.searchParams.get('functionId') ?? undefined;
    const where: Record<string, unknown> = {};
    if (status) where.status = status;
    if (functionId) where.functionId = functionId;
    const runs = await deps.scheduler.runs.list(
      Object.keys(where).length ? where : undefined,
    );
    return json({ runs });
  }

  const runMatch = path.match(/^\/runs\/([^/]+)$/);
  if (method === 'GET' && runMatch?.[1]) {
    const run = await deps.scheduler.runs.get(decodeURIComponent(runMatch[1]));
    if (!run) return json({ error: 'not found' }, { status: 404 });
    const memo = await deps.scheduler.steps.listMemo(run.id);
    return json({ run, memo });
  }

  const cancelMatch = path.match(/^\/runs\/([^/]+)\/cancel$/);
  if (method === 'POST' && cancelMatch?.[1]) {
    const run = await cancelRun(
      deps.scheduler,
      decodeURIComponent(cancelMatch[1]),
    );
    if (!run) return json({ error: 'not found' }, { status: 404 });
    return json({ run });
  }

  return json({ error: 'not found' }, { status: 404 });
}
