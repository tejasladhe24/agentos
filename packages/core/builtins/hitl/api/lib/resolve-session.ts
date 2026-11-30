type Env = Record<string, string | undefined>;

const DEFAULT_AUTH_BASE = 'http://127.0.0.1:6110';

function authApiBase(env: Env): string {
  if (env.AGENT_OS_AUTH_API_BASE) {
    return env.AGENT_OS_AUTH_API_BASE.replace(/\/$/, '');
  }
  const gateway = env.AGENT_OS_GLOBAL_GATEWAY_URL?.replace(/\/$/, '');
  if (gateway) return `${gateway}/api/ext/auth`;
  return DEFAULT_AUTH_BASE;
}

export type HitlSessionActor = {
  userId: string;
  orgId?: string;
  isSystemAdmin: boolean;
};

/**
 * Signed-in actor from the session cookie (never client-supplied headers).
 * Used to stamp approvals and scope list/resolve (ticket 140).
 */
export async function resolveSessionActor(
  request: Request,
  env: Env = Bun.env,
  fetchImpl: typeof fetch = fetch,
): Promise<HitlSessionActor | undefined> {
  const cookie = request.headers.get('cookie');
  if (!cookie) return undefined;
  try {
    const res = await fetchImpl(`${authApiBase(env)}/session`, {
      headers: { cookie },
    });
    if (!res.ok) return undefined;
    const body = (await res.json()) as {
      user?: { id?: unknown };
      orgId?: unknown;
      isSystemAdmin?: unknown;
      isOperator?: unknown;
    };
    const userId =
      typeof body.user?.id === 'string' && body.user.id ? body.user.id : '';
    if (!userId) return undefined;
    return {
      userId,
      ...(typeof body.orgId === 'string' && body.orgId
        ? { orgId: body.orgId }
        : {}),
      isSystemAdmin: body.isSystemAdmin === true || body.isOperator === true,
    };
  } catch {
    return undefined;
  }
}
