import { createDbPlansStore } from '@agentos/core/plans';
import { loadAgentosConfig } from '@agentos/core/config';

import { keys } from './env';
import { PLANS_PORT } from './lib/constants';
import { handlePlansRequest } from './lib/handle-request';

const env = keys();
const port = env.AGENT_OS_EXT_PLANS_PORT ?? PLANS_PORT;

let plansDisabled = false;
try {
  const cwd = process.cwd();
  const config = await loadAgentosConfig(cwd);
  plansDisabled = config.tenancy.orgs === 'single';
} catch {
  plansDisabled = false;
}

const store = createDbPlansStore();
await store.ensureDefaultPlan().catch((err) => {
  console.warn('[agentos plans] failed to seed default plan', err);
});

async function sessionFlags(request: Request): Promise<{
  isSystemAdmin: boolean;
  orgId?: string;
  isOrgAdmin: boolean;
}> {
  const cookie = request.headers.get('cookie');
  if (!cookie) return { isSystemAdmin: false, isOrgAdmin: false };
  const authBase = (
    Bun.env.AGENT_OS_AUTH_API_BASE ?? 'http://127.0.0.1:6110'
  ).replace(/\/$/, '');
  try {
    const res = await fetch(`${authBase}/session`, { headers: { cookie } });
    if (!res.ok) return { isSystemAdmin: false, isOrgAdmin: false };
    const body = (await res.json()) as {
      orgId?: string | null;
      roles?: string[];
      orgRole?: string | null;
    };
    const roles = Array.isArray(body.roles) ? body.roles : [];
    return {
      isSystemAdmin: roles.includes('system_admin'),
      orgId:
        typeof body.orgId === 'string' && body.orgId.trim()
          ? body.orgId.trim()
          : undefined,
      isOrgAdmin:
        body.orgRole === 'org_admin' || roles.includes('system_admin'),
    };
  } catch {
    return { isSystemAdmin: false, isOrgAdmin: false };
  }
}

const server = Bun.serve({
  port,
  async fetch(request) {
    return handlePlansRequest(
      {
        store,
        plansDisabled,
        checkSystemAdmin: async (req) =>
          (await sessionFlags(req)).isSystemAdmin,
        checkOrgAdmin: async (req) => {
          const s = await sessionFlags(req);
          return { ok: s.isOrgAdmin, orgId: s.orgId };
        },
        resolveOrgId: async (req) => (await sessionFlags(req)).orgId,
      },
      request,
    );
  },
});

console.log(
  `[agentos plans] listening on http://127.0.0.1:${server.port} (proxy /api/ext/plans/*) plansDisabled=${plansDisabled}`,
);
