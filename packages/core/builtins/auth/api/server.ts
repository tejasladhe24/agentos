import { loadAgentosConfig, resolveTenancy } from '@agentos/core/config';
import { CACHE_STORE_PORT } from '@agentos/core/builtins/cache-store/api/lib/constants';
import {
  createProviders,
  isProductionRuntime,
  isUnconfiguredProvider,
} from '@agentos/core/builtins/notifications/api/lib/providers/create-providers';
import { keys as notificationsKeys } from '@agentos/core/builtins/notifications/env';
import { keys } from './env';
import { AUTH_PORT } from './lib/constants';
import { createAuth } from './lib/create-auth';
import { handleAuthRequest } from './lib/handle-request';
import { watchOrgJoinApprovals } from './lib/org-join-hitl';

const env = keys();

// Verification and reset mail use the platform email provider (same env as notifications).
// Going through `POST /notify` would need an org or session, so call the provider directly.
const notifications = notificationsKeys();
const authEmail = createProviders({
  production: isProductionRuntime(),
  emailProvider: notifications.AGENT_OS_EXT_NOTIFICATIONS_EMAIL_PROVIDER,
  emailApiKey: notifications.AGENT_OS_EXT_NOTIFICATIONS_EMAIL_API_KEY,
  emailFrom: notifications.AGENT_OS_EXT_NOTIFICATIONS_EMAIL_FROM,
  emailAccountId: notifications.AGENT_OS_EXT_NOTIFICATIONS_EMAIL_ACCOUNT_ID,
}).email;

const port = env.AGENT_OS_EXT_AUTH_PORT ?? AUTH_PORT;

const cachePort =
  Number(Bun.env.AGENT_OS_EXT_CACHE_STORE_PORT) || CACHE_STORE_PORT;

const seedDemoUsers =
  env.AGENT_OS_EXT_AUTH_SEED_DEMO === 'true'
    ? true
    : env.AGENT_OS_EXT_AUTH_SEED_DEMO === 'false'
      ? false
      : undefined;

const appRoot =
  Bun.env.AGENT_OS_GLOBAL_APP_ROOT?.trim() ||
  Bun.env.AGENT_OS_APP_ROOT?.trim() ||
  process.cwd();
let tenancy = resolveTenancy(undefined);
try {
  const loaded = await loadAgentosConfig(appRoot);
  tenancy = loaded.tenancy;
} catch {
  // Auth may boot outside a consumer root (tests / isolated process).
}

const ctx = await createAuth({
  tenancy,
  secret: env.AGENT_OS_EXT_AUTH_SECRET,
  databaseUrl: env.AGENT_OS_EXT_AUTH_DB,
  baseURL: env.AGENT_OS_EXT_AUTH_BASE_URL,
  appOrigin: Bun.env.AGENT_OS_GLOBAL_APP_ORIGIN,
  seedDemoUsers,
  emailConfigured: !isUnconfiguredProvider(authEmail),
  sendEmail: async (message) => {
    const result = await authEmail.send({
      to: message.to,
      subject: message.subject,
      body: message.body,
    });
    if (!result.ok) {
      throw new Error(
        `[auth] email via ${result.provider} failed: ${result.error ?? 'unknown error'}`,
      );
    }
  },
  permissionCache: {
    baseUrl: `http://127.0.0.1:${cachePort}`,
  },
});

watchOrgJoinApprovals(ctx);

const server = Bun.serve({
  port,
  async fetch(request) {
    return handleAuthRequest(ctx, request);
  },
});

console.log(
  `[agentos auth] listening on http://127.0.0.1:${server.port} (proxy /api/ext/auth/*)`,
);
