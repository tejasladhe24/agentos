import type { DbStoreClient } from './db-store-client';
import type { FunctionRun, FunctionRunStatus } from './types';

export type Clock = () => Date;

export type CreateRunInput = {
  functionId: string;
  extensionId: string;
  orgId: string;
  userId: string;
  eventId: string;
  eventTopic: string;
  eventPayload: unknown;
  idempotencyKey: string;
};

export function createRunsStore(db: DbStoreClient, clock: Clock) {
  return {
    async createOrGet(input: CreateRunInput): Promise<{
      run: FunctionRun;
      created: boolean;
    }> {
      const existing = await db.findRunByIdempotency(
        input.functionId,
        input.idempotencyKey,
      );
      if (existing) return { run: existing, created: false };
      const now = clock().toISOString();
      const run: FunctionRun = {
        id: crypto.randomUUID(),
        functionId: input.functionId,
        extensionId: input.extensionId,
        orgId: input.orgId,
        userId: input.userId,
        status: 'queued',
        eventId: input.eventId,
        eventTopic: input.eventTopic,
        eventPayload: input.eventPayload,
        idempotencyKey: input.idempotencyKey,
        fencingEpoch: 0,
        attempts: 0,
        createdAt: now,
        updatedAt: now,
      };
      try {
        await db.insertRun(run);
        return { run, created: true };
      } catch (error) {
        // Race: another worker inserted first.
        const raced = await db.findRunByIdempotency(
          input.functionId,
          input.idempotencyKey,
        );
        if (raced) return { run: raced, created: false };
        const detail = error instanceof Error ? error.message : String(error);
        throw new Error(`failed to create function run: ${detail}`);
      }
    },

    async get(id: string) {
      return db.getRun(id);
    },

    async list(where?: Record<string, unknown>) {
      return db.listRuns(where);
    },

    async lease(
      run: FunctionRun,
      workerId: string,
      leaseMs: number,
    ): Promise<FunctionRun | undefined> {
      const now = clock();
      if (
        run.leaseUntil &&
        run.leaseUntil > now.toISOString() &&
        run.leaseOwner &&
        run.leaseOwner !== workerId
      ) {
        return undefined;
      }
      const next: FunctionRun = {
        ...run,
        status: run.status === 'paused' ? 'paused' : 'running',
        fencingEpoch: run.fencingEpoch + 1,
        leaseOwner: workerId,
        leaseUntil: new Date(now.getTime() + leaseMs).toISOString(),
        updatedAt: now.toISOString(),
      };
      return db.updateRun(next);
    },

    async save(
      run: FunctionRun,
      patch: Partial<FunctionRun>,
      expectedEpoch?: number,
    ): Promise<FunctionRun | undefined> {
      if (expectedEpoch !== undefined && run.fencingEpoch !== expectedEpoch) {
        return undefined;
      }
      const next: FunctionRun = {
        ...run,
        ...patch,
        updatedAt: clock().toISOString(),
      };
      return db.updateRun(next);
    },

    async setStatus(
      run: FunctionRun,
      status: FunctionRunStatus,
      extra: Partial<FunctionRun> = {},
      expectedEpoch?: number,
    ) {
      return this.save(run, { status, ...extra }, expectedEpoch);
    },
  };
}

export type RunsStore = ReturnType<typeof createRunsStore>;
