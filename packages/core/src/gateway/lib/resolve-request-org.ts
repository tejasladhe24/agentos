/**
 * Resolve the active org for gateway plan checks (ticket 124).
 * Prefer peer header; else session cookie via auth.
 */

import type { ProxyFetch } from './types';

export const GATEWAY_ORG_ID_HEADER = 'x-agentos-org-id';

export type ResolveRequestOrgOptions = {
  authApiBase?: string;
  fetchImpl?: ProxyFetch;
};

export async function resolveRequestOrgId(
  request: Request,
  options: ResolveRequestOrgOptions = {},
): Promise<string | undefined> {
  const header = request.headers.get(GATEWAY_ORG_ID_HEADER)?.trim();
  if (header) return header;

  const cookie = request.headers.get('cookie');
  if (!cookie) return undefined;

  const authBase = (
    options.authApiBase ??
    Bun.env.AGENT_OS_AUTH_API_BASE ??
    'http://127.0.0.1:6110'
  ).replace(/\/$/, '');
  const fetchImpl = options.fetchImpl ?? fetch;
  try {
    const res = await fetchImpl(`${authBase}/session`, {
      headers: { cookie },
    });
    if (!res.ok) return undefined;
    const body = (await res.json()) as { orgId?: string | null };
    return typeof body.orgId === 'string' && body.orgId.trim()
      ? body.orgId.trim()
      : undefined;
  } catch {
    return undefined;
  }
}
