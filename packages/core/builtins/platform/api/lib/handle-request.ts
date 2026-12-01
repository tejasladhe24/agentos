/**
 * HTTP surface for the platform control plane (tickets 181, 194).
 * Every route except /health requires a system_admin session. Connection
 * strings never appear in any response.
 */

import type { PlatformResult, PlatformService } from '@agentos/core/platform';

export type PlatformHandlerContext = {
  service: PlatformService;
  checkSystemAdmin?: (request: Request) => Promise<boolean>;
};

function json(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  if (!headers.has('content-type')) {
    headers.set('content-type', 'application/json; charset=utf-8');
  }
  return new Response(JSON.stringify(data), { ...init, headers });
}

function notFound(): Response {
  return json({ error: 'not_found' }, { status: 404 });
}

function methodNotAllowed(): Response {
  return json({ error: 'method_not_allowed' }, { status: 405 });
}

async function readJson(request: Request): Promise<unknown> {
  try {
    return (await request.json()) as unknown;
  } catch {
    return undefined;
  }
}

function asObject(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function reply<T>(result: PlatformResult<T>, status = 200): Response {
  if (!result.ok) {
    return json(
      { error: result.code, message: result.message },
      { status: result.status },
    );
  }
  return json(result.value, { status });
}

export async function handlePlatformRequest(
  ctx: PlatformHandlerContext,
  request: Request,
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  if (method === 'GET' && path === '/health') {
    return json({ ok: true });
  }

  const isAdmin = (await ctx.checkSystemAdmin?.(request)) ?? false;
  if (!isAdmin) {
    return request.headers.get('cookie')
      ? json({ error: 'forbidden' }, { status: 403 })
      : json({ error: 'unauthenticated' }, { status: 401 });
  }

  const segments = path.split('/').filter(Boolean);
  const [root, a, b, c] = segments;
  const svc = ctx.service;

  const needsBody = method === 'POST' || method === 'PATCH' || method === 'PUT';
  // Read the body exactly once. PUT /projects/:id/capabilities takes the
  // capability patch itself, so it is validated in the service, not here.
  const raw = needsBody ? await readJson(request) : undefined;
  const isCapabilityPut =
    method === 'PUT' && root === 'projects' && b === 'capabilities';
  const body = asObject(raw);
  if (needsBody && !isCapabilityPut && body === null) {
    return json(
      { error: 'invalid_json', message: 'request body must be a JSON object' },
      { status: 400 },
    );
  }
  const payload = body ?? {};

  // ---- clients ---------------------------------------------------------
  if (root === 'clients') {
    if (!a) {
      if (method === 'GET') {
        const includeArchived =
          url.searchParams.get('includeArchived') === 'true';
        return json({ items: await svc.listClients({ includeArchived }) });
      }
      if (method === 'POST') return reply(await svc.createClient(payload), 201);
      return methodNotAllowed();
    }
    if (!b) {
      if (method === 'GET') return reply(await svc.getClient(a));
      if (method === 'PATCH') return reply(await svc.updateClient(a, payload));
      return methodNotAllowed();
    }
    if (b === 'projects' && !c) {
      if (method === 'GET') {
        const includeArchived =
          url.searchParams.get('includeArchived') === 'true';
        const result = await svc.listClientProjects(a, { includeArchived });
        return result.ok ? json({ items: result.value }) : reply(result);
      }
      if (method === 'POST')
        return reply(await svc.createProject(a, payload), 201);
      return methodNotAllowed();
    }
    return notFound();
  }

  // ---- projects --------------------------------------------------------
  if (root === 'projects' && a) {
    if (!b) {
      if (method === 'GET') return reply(await svc.getProject(a));
      if (method === 'PATCH') return reply(await svc.updateProject(a, payload));
      return methodNotAllowed();
    }

    if (b === 'capabilities' && !c) {
      if (method === 'GET') return reply(await svc.getCapabilities(a));
      if (method === 'PUT') return reply(await svc.updateCapabilities(a, raw));
      return methodNotAllowed();
    }

    if (b === 'database' && !c) {
      if (method === 'PUT')
        return reply(await svc.rotateProjectDatabase(a, payload));
      return methodNotAllowed();
    }

    if (b === 'environments' && !c) {
      if (method === 'GET') {
        const result = await svc.listEnvironments(a);
        return result.ok ? json({ items: result.value }) : reply(result);
      }
      if (method === 'POST')
        return reply(await svc.createEnvironment(a, payload), 201);
      return methodNotAllowed();
    }

    if (b === 'environments' && c) {
      if (method === 'GET') return reply(await svc.getEnvironment(a, c));
      if (method === 'PATCH')
        return reply(await svc.updateEnvironment(a, c, payload));
      if (method === 'DELETE') return reply(await svc.deleteEnvironment(a, c));
      return methodNotAllowed();
    }
    return notFound();
  }

  return notFound();
}
