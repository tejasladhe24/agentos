import {
  createHttpIntegrationsBackend,
  createIntegrationsKit,
  createSessionOrgResolver,
  createSessionPermissionCheck,
  watchIntegrationChanges,
} from '@agentos/core/api/integrations';
import { stats as vectorStoreStats } from '@agentos/core/api/vector-store';

import { aiConfigFromEnv, keys } from './env';
import {
  createAiIntegrationDefinition,
  createAiModelResolver,
} from './lib/ai-integration';
import { handleAiIntegrationRoutes } from './lib/ai-integration-routes';
import { AI_PORT, DEFAULT_GATEWAY_URL } from './lib/constants';
import { createAiModels, getCachedAiModels } from './lib/create-model';
import { handleAiRequest } from './lib/handle-request';
import {
  createPlanUsageGate,
  resolveAiLimitsDisabled,
} from './lib/plan-usage-gate';
import {
  composeUsageRecorders,
  createAuditUsageRecorder,
} from './lib/usage-attribution';
import {
  createDbUsageCountersStore,
  createMeterUsageRecorder,
} from './lib/usage-meter';
import { handleUsageRoutes } from './lib/usage-routes';

const env = keys();

const port = env.AGENT_OS_EXT_AI_PORT ?? AI_PORT;
const gatewayUrl = env.AGENT_OS_EXT_AI_GATEWAY_URL ?? DEFAULT_GATEWAY_URL;
const models = createAiModels(aiConfigFromEnv(env));

if (models.mode === 'mock' && env.AGENT_OS_EXT_AI_MODEL) {
  console.warn(
    '[agentos ai] AGENT_OS_EXT_AI_MODEL is set but AGENT_OS_EXT_AI_PROVIDER is not; using mock models',
  );
}

const kit = createIntegrationsKit(createHttpIntegrationsBackend());
watchIntegrationChanges(kit);

const resolveOrg = createSessionOrgResolver();
const checkPermission = createSessionPermissionCheck();
const definition = createAiIntegrationDefinition({
  platform: models,
  buildModels: getCachedAiModels,
});

const resolveModels = createAiModelResolver({
  kit,
  platform: models,
  buildModels: getCachedAiModels,
  resolveOrgId: async (request) => {
    const org = await resolveOrg(request);
    return org.ok ? org.orgId : null;
  },
});

const handleIntegrations = (request: Request) =>
  handleAiIntegrationRoutes(
    {
      kit,
      definition,
      platform: models,
      resolveOrg,
      checkPermission,
      countVectors: async (orgId) =>
        (await vectorStoreStats({ orgId })).vectors,
    },
    request,
  );

const usageCounters = createDbUsageCountersStore();
const recordUsage = composeUsageRecorders(
  createMeterUsageRecorder(usageCounters),
  createAuditUsageRecorder(),
);
const limitsDisabled = await resolveAiLimitsDisabled();
const checkUsage = createPlanUsageGate({
  counters: usageCounters,
  limitsDisabled,
});

async function sessionFlags(request: Request): Promise<{
  orgId?: string;
  isSystemAdmin: boolean;
  isOrgAdmin: boolean;
}> {
  const cookie = request.headers.get('cookie');
  const headerOrg = request.headers.get('x-agentos-org-id')?.trim();
  if (!cookie) {
    return {
      orgId: headerOrg || undefined,
      isSystemAdmin: false,
      isOrgAdmin: Boolean(headerOrg),
    };
  }
  const authBase = (
    Bun.env.AGENT_OS_AUTH_API_BASE ?? 'http://127.0.0.1:6110'
  ).replace(/\/$/, '');
  try {
    const res = await fetch(`${authBase}/session`, { headers: { cookie } });
    if (!res.ok) {
      return {
        orgId: headerOrg || undefined,
        isSystemAdmin: false,
        isOrgAdmin: false,
      };
    }
    const body = (await res.json()) as {
      orgId?: string | null;
      roles?: string[];
      orgRole?: string | null;
    };
    const roles = Array.isArray(body.roles) ? body.roles : [];
    const orgId =
      (typeof body.orgId === 'string' && body.orgId.trim()
        ? body.orgId.trim()
        : undefined) ||
      headerOrg ||
      undefined;
    return {
      orgId,
      isSystemAdmin: roles.includes('system_admin'),
      isOrgAdmin:
        body.orgRole === 'org_admin' || roles.includes('system_admin'),
    };
  } catch {
    return {
      orgId: headerOrg || undefined,
      isSystemAdmin: false,
      isOrgAdmin: false,
    };
  }
}

const handleUsage = (request: Request) =>
  handleUsageRoutes(
    {
      counters: usageCounters,
      limitsDisabled,
      resolveOrgId: async (req) => (await sessionFlags(req)).orgId,
      checkSystemAdmin: async (req) => (await sessionFlags(req)).isSystemAdmin,
      checkOrgAdmin: async (req) => (await sessionFlags(req)).isOrgAdmin,
    },
    request,
  );

const server = Bun.serve({
  port,
  async fetch(request) {
    return handleAiRequest(
      {
        models,
        gatewayUrl,
        resolveModels,
        handleIntegrations,
        handleUsage,
        recordUsage,
        checkUsage,
        checkPermission,
      },
      request,
    );
  },
});

console.log(
  `[agentos ai] listening on http://127.0.0.1:${server.port} (proxy /api/ext/ai/*) mode=${models.mode} provider=${models.provider} model=${models.model}`,
);
