import type { DbStoreClient } from './db-store-client';
import type { FunctionStep } from './types';

export function createStepsStore(db: DbStoreClient) {
  return {
    async listMemo(runId: string): Promise<Record<string, unknown>> {
      const steps = await db.listSteps(runId);
      const memo: Record<string, unknown> = {};
      for (const step of steps) {
        memo[step.stepKey] = step.result;
      }
      return memo;
    },

    async saveStep(input: {
      runId: string;
      stepKey: string;
      result: unknown;
      fencingEpoch: number;
      existingEpoch: number;
    }): Promise<FunctionStep | undefined> {
      if (input.fencingEpoch < input.existingEpoch) {
        // Stale worker — reject.
        return undefined;
      }
      const step: FunctionStep = {
        id: `${input.runId}:${input.stepKey}`,
        runId: input.runId,
        stepKey: input.stepKey,
        result: input.result,
        fencingEpoch: input.fencingEpoch,
        completedAt: new Date().toISOString(),
      };
      try {
        return await db.insertStep(step);
      } catch {
        // Already memoized — treat as success (idempotent).
        const existing = (await db.listSteps(input.runId)).find(
          (s) => s.stepKey === input.stepKey,
        );
        return existing;
      }
    },
  };
}

export type StepsStore = ReturnType<typeof createStepsStore>;
