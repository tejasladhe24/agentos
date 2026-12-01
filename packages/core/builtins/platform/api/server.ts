import {
  createDbConnectionVault,
  createDbPlatformStore,
  createPlatformService,
  parsePlatformSecretsKey,
} from '@agentos/core/platform';

import { keys } from './env';
import { PLATFORM_PORT } from './lib/constants';
import { handlePlatformRequest } from './lib/handle-request';

const env = keys();
const port = env.AGENT_OS_EXT_PLATFORM_PORT ?? PLATFORM_PORT;

const service = createPlatformService({
  store: createDbPlatformStore(),
  vault: createDbConnectionVault(
    parsePlatformSecretsKey(env.AGENT_OS_PLATFORM_SECRETS_KEY),
  ),
});

if (!env.AGENT_OS_PLATFORM_SECRETS_KEY) {
  console.warn(
    '[agentos platform] AGENT_OS_PLATFORM_SECRETS_KEY is unset; creating projects with a BYO database will fail closed',
  );
}

async function isSystemAdmin(request: Request): Promise<boolean> {
  const cookie = request.headers.get('cookie');
  if (!cookie) return false;
  const authBase = (
    Bun.env.AGENT_OS_AUTH_API_BASE ?? 'http://127.0.0.1:6110'
  ).replace(/\/$/, '');
  try {
    const res = await fetch(`${authBase}/session`, { headers: { cookie } });
    if (!res.ok) return false;
    const body = (await res.json()) as { roles?: string[] };
    return Array.isArray(body.roles) && body.roles.includes('system_admin');
  } catch {
    return false;
  }
}

const server = Bun.serve({
  port,
  async fetch(request) {
    return handlePlatformRequest(
      { service, checkSystemAdmin: isSystemAdmin },
      request,
    );
  },
});

console.log(
  `[agentos platform] listening on http://127.0.0.1:${server.port} (proxy /api/ext/platform/*)`,
);
