import {
  FUNCTION_RUNS_COLLECTION,
  FUNCTION_STEPS_COLLECTION,
  FUNCTION_WAITS_COLLECTION,
} from './constants';
import type { FunctionRun, FunctionStep, FunctionWait } from './types';

export type DbStoreClient = {
  insertRun: (run: FunctionRun) => Promise<FunctionRun>;
  updateRun: (run: FunctionRun) => Promise<FunctionRun>;
  getRun: (id: string) => Promise<FunctionRun | undefined>;
  listRuns: (where?: Record<string, unknown>) => Promise<FunctionRun[]>;
  findRunByIdempotency: (
    functionId: string,
    idempotencyKey: string,
  ) => Promise<FunctionRun | undefined>;
  insertStep: (step: FunctionStep) => Promise<FunctionStep>;
  listSteps: (runId: string) => Promise<FunctionStep[]>;
  insertWait: (wait: FunctionWait) => Promise<FunctionWait>;
  deleteWait: (id: string) => Promise<void>;
  listWaits: (where?: Record<string, unknown>) => Promise<FunctionWait[]>;
  getWait: (id: string) => Promise<FunctionWait | undefined>;
};

type DocPayload = {
  items?: Array<{ id: string; data: Record<string, unknown> }>;
  documents?: Array<{ id: string; data: Record<string, unknown> }>;
};

function docs(payload: DocPayload) {
  return payload.items ?? payload.documents ?? [];
}

async function queryCollection(
  root: string,
  collection: string,
  body: Record<string, unknown>,
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const res = await fetch(
    `${root}/collections/${encodeURIComponent(collection)}/query`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(
      `db-store query failed (${res.status}): ${detail || res.statusText}`,
    );
  }
  return docs((await res.json()) as DocPayload);
}

async function insertCollection(
  root: string,
  collection: string,
  id: string,
  data: unknown,
): Promise<void> {
  const res = await fetch(
    `${root}/collections/${encodeURIComponent(collection)}/insert`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id, data }),
    },
  );
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(
      `db-store insert failed (${res.status}): ${detail || res.statusText}`,
    );
  }
}

async function updateCollection(
  root: string,
  collection: string,
  id: string,
  data: unknown,
): Promise<void> {
  const res = await fetch(
    `${root}/collections/${encodeURIComponent(collection)}/update`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id, data }),
    },
  );
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(
      `db-store update failed (${res.status}): ${detail || res.statusText}`,
    );
  }
}

async function deleteCollection(
  root: string,
  collection: string,
  id: string,
): Promise<void> {
  const res = await fetch(
    `${root}/collections/${encodeURIComponent(collection)}/delete`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id }),
    },
  );
  if (!res.ok && res.status !== 404) {
    const detail = await res.text();
    throw new Error(
      `db-store delete failed (${res.status}): ${detail || res.statusText}`,
    );
  }
}

function asRun(id: string, data: Record<string, unknown>): FunctionRun | null {
  if (typeof data.functionId !== 'string' || typeof data.status !== 'string') {
    return null;
  }
  return {
    id: typeof data.id === 'string' ? data.id : id,
    functionId: data.functionId,
    extensionId: typeof data.extensionId === 'string' ? data.extensionId : '',
    orgId: typeof data.orgId === 'string' ? data.orgId : '__platform__',
    userId: typeof data.userId === 'string' ? data.userId : '',
    status: data.status as FunctionRun['status'],
    eventId: typeof data.eventId === 'string' ? data.eventId : '',
    eventTopic: typeof data.eventTopic === 'string' ? data.eventTopic : '',
    eventPayload: data.eventPayload ?? null,
    idempotencyKey:
      typeof data.idempotencyKey === 'string' ? data.idempotencyKey : '',
    fencingEpoch: typeof data.fencingEpoch === 'number' ? data.fencingEpoch : 0,
    ...(typeof data.leaseOwner === 'string'
      ? { leaseOwner: data.leaseOwner }
      : {}),
    ...(typeof data.leaseUntil === 'string'
      ? { leaseUntil: data.leaseUntil }
      : {}),
    ...(typeof data.error === 'string' ? { error: data.error } : {}),
    ...(data.result !== undefined ? { result: data.result } : {}),
    attempts: typeof data.attempts === 'number' ? data.attempts : 0,
    createdAt:
      typeof data.createdAt === 'string'
        ? data.createdAt
        : new Date(0).toISOString(),
    updatedAt:
      typeof data.updatedAt === 'string'
        ? data.updatedAt
        : new Date(0).toISOString(),
  };
}

function asStep(
  id: string,
  data: Record<string, unknown>,
): FunctionStep | null {
  if (typeof data.runId !== 'string' || typeof data.stepKey !== 'string') {
    return null;
  }
  return {
    id: typeof data.id === 'string' ? data.id : id,
    runId: data.runId,
    stepKey: data.stepKey,
    result: data.result,
    fencingEpoch: typeof data.fencingEpoch === 'number' ? data.fencingEpoch : 0,
    completedAt:
      typeof data.completedAt === 'string'
        ? data.completedAt
        : new Date(0).toISOString(),
  };
}

function asWait(
  id: string,
  data: Record<string, unknown>,
): FunctionWait | null {
  if (
    typeof data.runId !== 'string' ||
    typeof data.stepKey !== 'string' ||
    typeof data.event !== 'string'
  ) {
    return null;
  }
  return {
    id: typeof data.id === 'string' ? data.id : id,
    runId: data.runId,
    stepKey: data.stepKey,
    event: data.event,
    matchPath: typeof data.matchPath === 'string' ? data.matchPath : '',
    matchValue: data.matchValue,
    timeoutAt:
      typeof data.timeoutAt === 'string'
        ? data.timeoutAt
        : new Date(0).toISOString(),
    createdAt:
      typeof data.createdAt === 'string'
        ? data.createdAt
        : new Date(0).toISOString(),
  };
}

export function createDbStoreClient(baseUrl: string): DbStoreClient {
  const root = baseUrl.replace(/\/+$/, '');

  return {
    async insertRun(run) {
      await insertCollection(root, FUNCTION_RUNS_COLLECTION, run.id, run);
      return run;
    },
    async updateRun(run) {
      await updateCollection(root, FUNCTION_RUNS_COLLECTION, run.id, run);
      return run;
    },
    async getRun(id) {
      const rows = await queryCollection(root, FUNCTION_RUNS_COLLECTION, {
        where: { id },
        limit: 1,
      });
      const doc = rows[0];
      return doc ? (asRun(doc.id, doc.data) ?? undefined) : undefined;
    },
    async listRuns(where) {
      const rows = await queryCollection(root, FUNCTION_RUNS_COLLECTION, {
        ...(where ? { where } : {}),
        limit: 500,
      });
      return rows
        .map((d) => asRun(d.id, d.data))
        .filter((r): r is FunctionRun => r !== null)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async findRunByIdempotency(functionId, idempotencyKey) {
      const rows = await queryCollection(root, FUNCTION_RUNS_COLLECTION, {
        where: { functionId, idempotencyKey },
        limit: 1,
      });
      const doc = rows[0];
      return doc ? (asRun(doc.id, doc.data) ?? undefined) : undefined;
    },
    async insertStep(step) {
      await insertCollection(root, FUNCTION_STEPS_COLLECTION, step.id, step);
      return step;
    },
    async listSteps(runId) {
      const rows = await queryCollection(root, FUNCTION_STEPS_COLLECTION, {
        where: { runId },
        limit: 500,
      });
      return rows
        .map((d) => asStep(d.id, d.data))
        .filter((s): s is FunctionStep => s !== null);
    },
    async insertWait(wait) {
      await insertCollection(root, FUNCTION_WAITS_COLLECTION, wait.id, wait);
      return wait;
    },
    async deleteWait(id) {
      await deleteCollection(root, FUNCTION_WAITS_COLLECTION, id);
    },
    async listWaits(where) {
      const rows = await queryCollection(root, FUNCTION_WAITS_COLLECTION, {
        ...(where ? { where } : {}),
        limit: 500,
      });
      return rows
        .map((d) => asWait(d.id, d.data))
        .filter((w): w is FunctionWait => w !== null);
    },
    async getWait(id) {
      const rows = await queryCollection(root, FUNCTION_WAITS_COLLECTION, {
        where: { id },
        limit: 1,
      });
      const doc = rows[0];
      return doc ? (asWait(doc.id, doc.data) ?? undefined) : undefined;
    },
  };
}
