import { PLATFORM_ORG_ID } from './constants';
import { pathEquals } from './match-path';
import { invokeFunctionHandler } from './hmac-rpc';
import type { RunsStore } from './runs-store';
import type { StepsStore } from './steps-store';
import type { WaitsStore } from './waits-store';
import type {
  FunctionDefinition,
  FunctionRun,
  InvokeEvent,
  InvokeResponse,
} from './types';

export type OutboxMessage = {
  id: string;
  topic: string;
  payload: unknown;
  orgId?: string;
};

export type EventsClient = {
  claim: (input: {
    limit: number;
    topics: string[];
  }) => Promise<OutboxMessage[]>;
  ack: (id: string) => Promise<void>;
  nack: (id: string, error?: string) => Promise<void>;
};

export type SchedulerDeps = {
  runs: RunsStore;
  steps: StepsStore;
  waits: WaitsStore;
  events: EventsClient;
  definitions: () => FunctionDefinition[];
  hmacSecret: string;
  workerId: string;
  leaseMs: number;
  maxAttempts: number;
  claimLimit: number;
  isExtensionEnabled: (extensionId: string) => boolean | Promise<boolean>;
  clock?: () => Date;
  fetchImpl?: typeof fetch;
};

function payloadEnvelope(msg: OutboxMessage): Record<string, unknown> {
  const data =
    msg.payload &&
    typeof msg.payload === 'object' &&
    !Array.isArray(msg.payload)
      ? (msg.payload as Record<string, unknown>)
      : { value: msg.payload };
  return { data, topic: msg.topic, id: msg.id };
}

function extractIdentity(payload: unknown): {
  userId: string;
  orgId: string;
} {
  const obj =
    payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : {};
  const userId =
    (typeof obj.userId === 'string' && obj.userId) ||
    (typeof obj.requesterUserId === 'string' && obj.requesterUserId) ||
    'system';
  const orgId = (typeof obj.orgId === 'string' && obj.orgId) || PLATFORM_ORG_ID;
  return { userId, orgId };
}

function defsForTopic(
  defs: FunctionDefinition[],
  topic: string,
): FunctionDefinition[] {
  return defs.filter((d) => d.on.includes(topic));
}

function topicsFromDefs(defs: FunctionDefinition[]): string[] {
  const set = new Set<string>(['hitl.resolved']);
  for (const d of defs) {
    for (const t of d.on) set.add(t);
  }
  return [...set];
}

async function runningCount(
  runs: RunsStore,
  functionId: string,
): Promise<number> {
  const list = await runs.list({ functionId, status: 'running' });
  return list.length;
}

async function applyResponse(
  deps: SchedulerDeps,
  run: FunctionRun,
  response: InvokeResponse,
): Promise<FunctionRun | undefined> {
  const epoch = run.fencingEpoch;

  if (response.fencingEpoch !== epoch) {
    // Stale fencing — ignore.
    return undefined;
  }

  if (response.status === 'paused') {
    return deps.runs.setStatus(run, 'paused', {}, epoch);
  }

  if (response.status === 'step') {
    const saved = await deps.steps.saveStep({
      runId: run.id,
      stepKey: response.stepKey,
      result: response.result,
      fencingEpoch: response.fencingEpoch,
      existingEpoch: epoch,
    });
    if (!saved) return undefined;
    // Requeue for next step.
    return deps.runs.setStatus(run, 'queued', {}, epoch);
  }

  if (response.status === 'waiting') {
    await deps.waits.put({
      runId: run.id,
      stepKey: response.stepKey,
      event: response.wait.event,
      matchPath: response.wait.matchPath,
      matchValue: response.wait.matchValue,
      timeoutAt: response.wait.timeoutAt,
    });
    return deps.runs.setStatus(run, 'waiting', {}, epoch);
  }

  if (response.status === 'sleep') {
    await deps.waits.put({
      runId: run.id,
      stepKey: response.stepKey,
      event: '__sleep__',
      matchPath: '',
      matchValue: null,
      timeoutAt: response.sleepUntil,
    });
    return deps.runs.setStatus(run, 'sleeping', {}, epoch);
  }

  if (response.status === 'complete') {
    const waits = await deps.waits.listForRun(run.id);
    for (const w of waits) await deps.waits.remove(w.id);
    return deps.runs.setStatus(
      run,
      'completed',
      { result: response.result },
      epoch,
    );
  }

  // error
  const attempts = run.attempts + 1;
  if (attempts >= deps.maxAttempts) {
    return deps.runs.setStatus(
      run,
      'failed',
      { error: response.error, attempts },
      epoch,
    );
  }
  return deps.runs.setStatus(
    run,
    'queued',
    { error: response.error, attempts },
    epoch,
  );
}

async function executeRun(
  deps: SchedulerDeps,
  run: FunctionRun,
  def: FunctionDefinition,
): Promise<void> {
  const enabled = await deps.isExtensionEnabled(def.extensionId);
  if (!enabled) {
    await deps.runs.setStatus(run, 'paused');
    return;
  }

  if (def.concurrency && def.concurrency > 0) {
    const active = await runningCount(deps.runs, def.id);
    if (active >= def.concurrency && run.status !== 'running') {
      return;
    }
  }

  const leased = await deps.runs.lease(run, deps.workerId, deps.leaseMs);
  if (!leased || leased.status === 'paused') {
    if (leased?.status === 'paused') return;
    return;
  }

  const memo = await deps.steps.listMemo(leased.id);
  const payloadOrg =
    leased.eventPayload &&
    typeof leased.eventPayload === 'object' &&
    !Array.isArray(leased.eventPayload) &&
    typeof (leased.eventPayload as Record<string, unknown>).orgId === 'string'
      ? ((leased.eventPayload as Record<string, unknown>).orgId as string)
      : undefined;
  const event: InvokeEvent = {
    id: leased.eventId,
    topic: leased.eventTopic,
    data: leased.eventPayload,
    userId: leased.userId,
    // Prefer tenant from payload for handlers (HITL metadata); run.orgId is platform.
    orgId:
      payloadOrg && payloadOrg !== PLATFORM_ORG_ID ? payloadOrg : undefined,
  };

  const response = await invokeFunctionHandler(
    def.invokeUrl,
    deps.hmacSecret,
    {
      runId: leased.id,
      event,
      memo,
      fencingEpoch: leased.fencingEpoch,
    },
    deps.fetchImpl,
  );

  const updated = await applyResponse(deps, leased, response);
  // Continue stepping while queued after a step memo save.
  if (updated?.status === 'queued') {
    await executeRun(deps, updated, def);
  }
}

async function wakeRun(
  deps: SchedulerDeps,
  run: FunctionRun,
  stepKey: string,
  result: unknown,
): Promise<void> {
  const saved = await deps.steps.saveStep({
    runId: run.id,
    stepKey,
    result,
    fencingEpoch: run.fencingEpoch,
    existingEpoch: run.fencingEpoch,
  });
  if (!saved) return;
  const waits = await deps.waits.listForRun(run.id);
  for (const w of waits) await deps.waits.remove(w.id);
  const queued = await deps.runs.setStatus(run, 'queued');
  if (!queued) return;
  const def = deps.definitions().find((d) => d.id === run.functionId);
  if (!def) return;
  await executeRun(deps, queued, def);
}

async function handleTriggerEvent(
  deps: SchedulerDeps,
  msg: OutboxMessage,
): Promise<void> {
  const defs = defsForTopic(deps.definitions(), msg.topic);
  const envelope = payloadEnvelope(msg);
  for (const def of defs) {
    if (def.match && !pathEquals(envelope, def.match.path, def.match.value)) {
      continue;
    }
    const enabled = await deps.isExtensionEnabled(def.extensionId);
    const { userId, orgId: requesterOrgId } = extractIdentity(msg.payload);
    const idempotencyKey = msg.id; // default = event id
    // function_* are platform collections — document orgId must be
    // `__platform__` (db-store stampOrgData). Tenant lives on eventPayload.
    const eventPayload =
      msg.payload && typeof msg.payload === 'object'
        ? {
            ...(msg.payload as Record<string, unknown>),
            ...(requesterOrgId !== PLATFORM_ORG_ID
              ? { orgId: requesterOrgId }
              : {}),
            userId,
          }
        : { value: msg.payload, userId, orgId: requesterOrgId };
    const { run, created } = await deps.runs.createOrGet({
      functionId: def.id,
      extensionId: def.extensionId,
      orgId: PLATFORM_ORG_ID,
      userId,
      eventId: msg.id,
      eventTopic: msg.topic,
      eventPayload,
      idempotencyKey,
    });
    if (!created) continue;
    if (!enabled) {
      await deps.runs.setStatus(run, 'paused');
      continue;
    }
    await executeRun(deps, run, def);
  }
}

async function handleWakeEvent(
  deps: SchedulerDeps,
  msg: OutboxMessage,
): Promise<void> {
  const envelope = payloadEnvelope(msg);
  const waits = await deps.waits.listByEvent(msg.topic);
  for (const wait of waits) {
    if (
      wait.matchPath &&
      !pathEquals(envelope, wait.matchPath, wait.matchValue)
    ) {
      continue;
    }
    const run = await deps.runs.get(wait.runId);
    if (!run || (run.status !== 'waiting' && run.status !== 'sleeping')) {
      await deps.waits.remove(wait.id);
      continue;
    }
    await wakeRun(deps, run, wait.stepKey, envelope.data ?? msg.payload);
  }
}

async function handleTimeouts(deps: SchedulerDeps): Promise<void> {
  const clock = deps.clock ?? (() => new Date());
  const nowIso = clock().toISOString();
  const waits = await deps.waits.listAll();
  for (const wait of waits) {
    if (wait.timeoutAt > nowIso) continue;
    const run = await deps.runs.get(wait.runId);
    if (!run) {
      await deps.waits.remove(wait.id);
      continue;
    }
    if (run.status !== 'waiting' && run.status !== 'sleeping') {
      await deps.waits.remove(wait.id);
      continue;
    }
    // Timeout → step result null (ticket default).
    await wakeRun(deps, run, wait.stepKey, null);
  }
}

async function resumePaused(deps: SchedulerDeps): Promise<void> {
  const paused = await deps.runs.list({ status: 'paused' });
  for (const run of paused) {
    const enabled = await deps.isExtensionEnabled(run.extensionId);
    if (!enabled) continue;
    const def = deps.definitions().find((d) => d.id === run.functionId);
    if (!def) continue;
    const queued = await deps.runs.setStatus(run, 'queued');
    if (queued) await executeRun(deps, queued, def);
  }

  // Also drive queued runs (post-step or freshly created).
  const queued = await deps.runs.list({ status: 'queued' });
  for (const run of queued) {
    const def = deps.definitions().find((d) => d.id === run.functionId);
    if (!def) continue;
    await executeRun(deps, run, def);
  }
}

/**
 * One scheduler tick: claim filtered outbox, create/wake runs, resume paused,
 * expire waits.
 */
export async function tickScheduler(deps: SchedulerDeps): Promise<void> {
  const defs = deps.definitions();
  const topics = topicsFromDefs(defs);

  let messages: OutboxMessage[] = [];
  try {
    messages = await deps.events.claim({
      limit: deps.claimLimit,
      topics,
    });
  } catch (error) {
    console.error('[agentos functions] claim failed', error);
  }

  for (const msg of messages) {
    try {
      // Always try wait wake first (hitl.resolved / custom wait topics).
      await handleWakeEvent(deps, msg);
      if (defsForTopic(defs, msg.topic).length > 0) {
        await handleTriggerEvent(deps, msg);
      }
      await deps.events.ack(msg.id);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      console.error('[agentos functions] message handling failed', detail);
      try {
        await deps.events.nack(msg.id, detail);
      } catch {
        /* ignore */
      }
    }
  }

  await handleTimeouts(deps);
  await resumePaused(deps);
}

export async function cancelRun(
  deps: Pick<SchedulerDeps, 'runs' | 'waits'>,
  runId: string,
): Promise<FunctionRun | undefined> {
  const run = await deps.runs.get(runId);
  if (!run) return undefined;
  if (
    run.status === 'completed' ||
    run.status === 'failed' ||
    run.status === 'cancelled'
  ) {
    return run;
  }
  const waits = await deps.waits.listForRun(runId);
  for (const w of waits) await deps.waits.remove(w.id);
  return deps.runs.setStatus(run, 'cancelled');
}
