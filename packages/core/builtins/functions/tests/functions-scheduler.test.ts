import { describe, expect, test } from 'bun:test';

import { createRunsStore } from '../api/lib/runs-store';
import { createStepsStore } from '../api/lib/steps-store';
import { createWaitsStore } from '../api/lib/waits-store';
import {
  cancelRun,
  tickScheduler,
  type EventsClient,
  type OutboxMessage,
  type SchedulerDeps,
} from '../api/lib/scheduler';
import type {
  FunctionDefinition,
  FunctionRun,
  FunctionStep,
  FunctionWait,
  InvokeRequest,
  InvokeResponse,
} from '../api/lib/types';
import type { DbStoreClient } from '../api/lib/db-store-client';
import {
  signFunctionsRequest,
  verifyFunctionsRequest,
} from '../api/lib/hmac-rpc';
import {
  defineFunction,
  executeFunctionInvoke,
  serveFunctions,
} from '@agentos/core/api/functions';
import { createApp } from '@agentos/core/api';

function memoryDb(): DbStoreClient & {
  runs: Map<string, FunctionRun>;
  steps: Map<string, FunctionStep>;
  waits: Map<string, FunctionWait>;
} {
  const runs = new Map<string, FunctionRun>();
  const steps = new Map<string, FunctionStep>();
  const waits = new Map<string, FunctionWait>();
  return {
    runs,
    steps,
    waits,
    async insertRun(run) {
      if (
        [...runs.values()].some(
          (r) =>
            r.functionId === run.functionId &&
            r.idempotencyKey === run.idempotencyKey,
        )
      ) {
        throw new Error('duplicate');
      }
      runs.set(run.id, run);
      return run;
    },
    async updateRun(run) {
      runs.set(run.id, run);
      return run;
    },
    async getRun(id) {
      return runs.get(id);
    },
    async listRuns(where) {
      let all = [...runs.values()];
      if (where) {
        for (const [k, v] of Object.entries(where)) {
          all = all.filter((r) => (r as Record<string, unknown>)[k] === v);
        }
      }
      return all;
    },
    async findRunByIdempotency(functionId, idempotencyKey) {
      return [...runs.values()].find(
        (r) =>
          r.functionId === functionId && r.idempotencyKey === idempotencyKey,
      );
    },
    async insertStep(step) {
      if (steps.has(step.id)) throw new Error('duplicate step');
      steps.set(step.id, step);
      return step;
    },
    async listSteps(runId) {
      return [...steps.values()].filter((s) => s.runId === runId);
    },
    async insertWait(wait) {
      waits.set(wait.id, wait);
      return wait;
    },
    async deleteWait(id) {
      waits.delete(id);
    },
    async listWaits(where) {
      let all = [...waits.values()];
      if (where) {
        for (const [k, v] of Object.entries(where)) {
          all = all.filter((w) => (w as Record<string, unknown>)[k] === v);
        }
      }
      return all;
    },
    async getWait(id) {
      return waits.get(id);
    },
  };
}

function mockEvents(messages: OutboxMessage[] = []): EventsClient & {
  acked: string[];
  queue: OutboxMessage[];
} {
  const queue = [...messages];
  const acked: string[] = [];
  return {
    queue,
    acked,
    async claim({ topics }) {
      const topicSet = new Set(topics);
      const claimed: OutboxMessage[] = [];
      const rest: OutboxMessage[] = [];
      for (const m of queue) {
        if (topicSet.has(m.topic) && claimed.length < 50) claimed.push(m);
        else rest.push(m);
      }
      queue.length = 0;
      queue.push(...rest);
      return claimed;
    },
    async ack(id) {
      acked.push(id);
    },
    async nack() {},
  };
}

describe('functions HMAC', () => {
  test('rejects unsigned and replayed invokes', async () => {
    const secret = 'test-secret';
    const body = '{"runId":"r1"}';
    const { timestamp, signature } = await signFunctionsRequest(
      secret,
      body,
      1_000_000,
    );
    expect(
      (await verifyFunctionsRequest(secret, body, null, null, 1_000_000)).ok,
    ).toBe(false);
    expect(
      (
        await verifyFunctionsRequest(
          secret,
          body,
          timestamp,
          signature,
          1_000_000 + 10 * 60 * 1000,
        )
      ).ok,
    ).toBe(false);
    expect(
      (
        await verifyFunctionsRequest(
          secret,
          body,
          timestamp,
          signature,
          1_000_000,
        )
      ).ok,
    ).toBe(true);
  });
});

describe('functions SDK replay', () => {
  test('step replay skips completed memo; wait suspends', async () => {
    let sideEffects = 0;
    const def = defineFunction(
      { id: 'demo', on: 'demo.event' },
      async ({ step }) => {
        await step.run('a', async () => {
          sideEffects += 1;
          return { ok: true };
        });
        await step.waitForEvent('w', {
          event: 'hitl.resolved',
          match: 'data.approvalId',
          value: 'a1',
        });
        return { done: true };
      },
    );

    const first = await executeFunctionInvoke(def, {
      runId: 'run-1',
      event: { id: 'e1', topic: 'demo.event', data: {} },
      memo: {},
      fencingEpoch: 1,
    });
    expect(first.status).toBe('step');
    expect(sideEffects).toBe(1);

    const second = await executeFunctionInvoke(def, {
      runId: 'run-1',
      event: { id: 'e1', topic: 'demo.event', data: {} },
      memo: { a: { ok: true } },
      fencingEpoch: 2,
    });
    expect(second.status).toBe('waiting');
    expect(sideEffects).toBe(1);

    const third = await executeFunctionInvoke(def, {
      runId: 'run-1',
      event: { id: 'e1', topic: 'demo.event', data: {} },
      memo: {
        a: { ok: true },
        w: { decision: 'approved' },
      },
      fencingEpoch: 3,
    });
    expect(third).toMatchObject({ status: 'complete', result: { done: true } });
  });

  test('serveFunctions rejects unsigned', async () => {
    const def = defineFunction({ id: 'x', on: 't' }, async () => ({
      ok: true,
    }));
    const app = createApp();
    serveFunctions(app, [def], { secret: 's3cret' });
    const res = await app.fetch(
      new Request('http://127.0.0.1/_functions/x', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          runId: 'r',
          event: { id: 'e', topic: 't', data: {} },
          memo: {},
          fencingEpoch: 1,
        }),
      }),
    );
    expect(res.status).toBe(401);
  });
});

describe('functions scheduler', () => {
  test('duplicate event → one run; wait resumes; cancel', async () => {
    const db = memoryDb();
    const clock = { now: new Date('2026-01-01T00:00:00.000Z') };
    const runs = createRunsStore(db, () => new Date(clock.now));
    const steps = createStepsStore(db);
    const waits = createWaitsStore(db);
    const events = mockEvents([
      {
        id: 'evt-1',
        topic: 'invoice.approved-for-payment',
        payload: { vendor: 'Acme', userId: 'u1', orgId: 'o1' },
        orgId: 'o1',
      },
      {
        id: 'evt-1-dup',
        topic: 'invoice.approved-for-payment',
        payload: { vendor: 'Acme', userId: 'u1', orgId: 'o1' },
        orgId: 'o1',
      },
    ]);
    // Force same idempotency by using event id as key — second message has
    // different id so would create second run. Simulate duplicate by same id:
    events.queue[1]!.id = 'evt-1';

    const def: FunctionDefinition = {
      id: 'pay-invoice',
      extensionId: 'invoice-bot',
      on: ['invoice.approved-for-payment'],
      invokeUrl: 'http://handler/pay',
    };

    let invokeCount = 0;
    const fetchImpl: typeof fetch = (async (
      _url: string,
      init?: RequestInit,
    ) => {
      invokeCount += 1;
      const req = JSON.parse(String(init?.body)) as InvokeRequest;
      if (!Object.keys(req.memo).length) {
        const body: InvokeResponse = {
          status: 'step',
          stepKey: 'request-approval',
          result: { id: 'appr-1' },
          fencingEpoch: req.fencingEpoch,
        };
        return Response.json(body);
      }
      if (!('await-decision' in req.memo)) {
        const body: InvokeResponse = {
          status: 'waiting',
          stepKey: 'await-decision',
          wait: {
            event: 'hitl.resolved',
            matchPath: 'data.approvalId',
            matchValue: 'appr-1',
            timeoutAt: '2026-01-08T00:00:00.000Z',
          },
          fencingEpoch: req.fencingEpoch,
        };
        return Response.json(body);
      }
      return Response.json({
        status: 'complete',
        result: { paid: true },
        fencingEpoch: req.fencingEpoch,
      } satisfies InvokeResponse);
    }) as unknown as typeof fetch;

    const deps: SchedulerDeps = {
      runs,
      steps,
      waits,
      events,
      definitions: () => [def],
      hmacSecret: 'secret',
      workerId: 'w1',
      leaseMs: 30_000,
      maxAttempts: 5,
      claimLimit: 20,
      isExtensionEnabled: () => true,
      clock: () => new Date(clock.now),
      fetchImpl,
    };

    await tickScheduler(deps);
    expect(db.runs.size).toBe(1);
    const run = [...db.runs.values()][0]!;
    expect(run.status).toBe('waiting');
    expect(db.waits.size).toBe(1);

    // Resume via hitl.resolved
    events.queue.push({
      id: 'evt-hitl',
      topic: 'hitl.resolved',
      payload: { approvalId: 'appr-1', decision: 'approved' },
    });
    await tickScheduler(deps);
    const done = await runs.get(run.id);
    expect(done?.status).toBe('completed');
    expect(done?.result).toEqual({ paid: true });
    expect(invokeCount).toBeGreaterThan(1);

    const cancelled = await cancelRun(deps, run.id);
    expect(cancelled?.status).toBe('completed'); // already terminal
  });

  test('stale fencing epoch rejected on step save', async () => {
    const db = memoryDb();
    const steps = createStepsStore(db);
    const saved = await steps.saveStep({
      runId: 'r1',
      stepKey: 'a',
      result: 1,
      fencingEpoch: 2,
      existingEpoch: 2,
    });
    expect(saved).toBeTruthy();
    const stale = await steps.saveStep({
      runId: 'r1',
      stepKey: 'b',
      result: 2,
      fencingEpoch: 1,
      existingEpoch: 2,
    });
    expect(stale).toBeUndefined();
  });

  test('disabled extension pauses; re-enable resumes', async () => {
    const db = memoryDb();
    const runs = createRunsStore(db, () => new Date());
    const steps = createStepsStore(db);
    const waits = createWaitsStore(db);
    const events = mockEvents([
      {
        id: 'e1',
        topic: 't',
        payload: { userId: 'u', orgId: 'o' },
      },
    ]);
    const def: FunctionDefinition = {
      id: 'fn',
      extensionId: 'ext',
      on: ['t'],
      invokeUrl: 'http://handler/fn',
    };
    let enabled = false;
    const deps: SchedulerDeps = {
      runs,
      steps,
      waits,
      events,
      definitions: () => [def],
      hmacSecret: 's',
      workerId: 'w',
      leaseMs: 30_000,
      maxAttempts: 3,
      claimLimit: 10,
      isExtensionEnabled: () => enabled,
      fetchImpl: (async (_u: string | URL | Request, init?: RequestInit) => {
        const req = JSON.parse(String(init?.body)) as InvokeRequest;
        return Response.json({
          status: 'complete',
          result: { ok: true },
          fencingEpoch: req.fencingEpoch,
        });
      }) as unknown as typeof fetch,
    };

    await tickScheduler(deps);
    expect([...db.runs.values()][0]?.status).toBe('paused');

    enabled = true;
    await tickScheduler(deps);
    expect([...db.runs.values()][0]?.status).toBe('completed');
  });
});
