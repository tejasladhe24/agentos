import type { DbStoreClient } from './db-store-client';
import type { FunctionWait } from './types';

export function createWaitsStore(db: DbStoreClient) {
  return {
    async put(wait: Omit<FunctionWait, 'id' | 'createdAt'> & { id?: string }) {
      const record: FunctionWait = {
        id: wait.id ?? crypto.randomUUID(),
        runId: wait.runId,
        stepKey: wait.stepKey,
        event: wait.event,
        matchPath: wait.matchPath,
        matchValue: wait.matchValue,
        timeoutAt: wait.timeoutAt,
        createdAt: new Date().toISOString(),
      };
      return db.insertWait(record);
    },

    async remove(id: string) {
      await db.deleteWait(id);
    },

    async listByEvent(event: string) {
      return db.listWaits({ event });
    },

    async listAll() {
      return db.listWaits();
    },

    async listForRun(runId: string) {
      return db.listWaits({ runId });
    },
  };
}

export type WaitsStore = ReturnType<typeof createWaitsStore>;
