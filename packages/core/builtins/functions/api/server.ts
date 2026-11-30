import { keys } from './env';
import { FUNCTIONS_PORT } from './lib/constants';
import { createDbStoreClient } from './lib/db-store-client';
import { createEventsClient } from './lib/events-client';
import { handleFunctionsRequest } from './lib/handle-request';
import {
  parseDisabledExtensions,
  parseFunctionsRegistry,
} from './lib/registry';
import { createRunsStore } from './lib/runs-store';
import type { SchedulerDeps } from './lib/scheduler';
import { tickScheduler } from './lib/scheduler';
import { createStepsStore } from './lib/steps-store';
import { createWaitsStore } from './lib/waits-store';

const env = keys();

const port = env.AGENT_OS_EXT_FUNCTIONS_PORT ?? FUNCTIONS_PORT;
const dbHost = env.AGENT_OS_EXT_FUNCTIONS_DB_STORE_HOST ?? '127.0.0.1';
const dbPort = env.AGENT_OS_EXT_FUNCTIONS_DB_STORE_PORT ?? 6111;

const hmacSecret =
  env.AGENT_OS_FUNCTIONS_HMAC_SECRET?.trim() ||
  env.AGENT_OS_EVENTS_SERVICE_TOKEN?.trim() ||
  'dev-functions-hmac-secret';

const definitions = parseFunctionsRegistry(env.AGENT_OS_FUNCTIONS_REGISTRY);
let disabled = parseDisabledExtensions(
  env.AGENT_OS_FUNCTIONS_DISABLED_EXTENSIONS,
);

const db = createDbStoreClient(`http://${dbHost}:${dbPort}`);
const runs = createRunsStore(db, () => new Date());
const steps = createStepsStore(db);
const waits = createWaitsStore(db);
const events = createEventsClient(Bun.env);

const SERVICE_TOKEN = env.AGENT_OS_EVENTS_SERVICE_TOKEN?.trim() || '';

function authenticateService(request: Request): boolean {
  if (!SERVICE_TOKEN) return true;
  const auth = request.headers.get('authorization') ?? '';
  const bearer = auth.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  const header = request.headers.get('x-agentos-service-token')?.trim();
  return bearer === SERVICE_TOKEN || header === SERVICE_TOKEN;
}

const scheduler: SchedulerDeps = {
  runs,
  steps,
  waits,
  events,
  definitions: () => definitions,
  hmacSecret,
  workerId: `functions-${process.pid}`,
  leaseMs: env.AGENT_OS_EXT_FUNCTIONS_LEASE_MS,
  maxAttempts: env.AGENT_OS_EXT_FUNCTIONS_MAX_ATTEMPTS,
  claimLimit: env.AGENT_OS_EXT_FUNCTIONS_CLAIM_LIMIT,
  isExtensionEnabled: (extensionId) => !disabled.has(extensionId),
};

const server = Bun.serve({
  port,
  async fetch(request) {
    // Hot-reload disabled set from header for tests / ops.
    const disabledHeader = request.headers.get('x-agentos-disabled-extensions');
    if (disabledHeader) {
      disabled = parseDisabledExtensions(disabledHeader);
    }
    return handleFunctionsRequest(
      {
        scheduler,
        definitions: () => definitions,
        authenticateService,
      },
      request,
    );
  },
});

const tickMs = env.AGENT_OS_EXT_FUNCTIONS_TICK_MS;
setInterval(() => {
  void tickScheduler(scheduler).catch((error) => {
    console.error('[agentos functions] tick failed', error);
  });
}, tickMs);

console.log(
  `[agentos functions] listening on http://127.0.0.1:${server.port} (proxy /api/ext/functions/*) db-store=http://${dbHost}:${dbPort} defs=${definitions.length}`,
);
