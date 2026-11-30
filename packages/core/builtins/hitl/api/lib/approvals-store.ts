import type {
  Approval,
  ApprovalStatus,
  DbStoreClient,
} from './db-store-client';

export type { Approval, ApprovalStatus };

export type CreateApprovalInput = {
  title: string;
  body?: string;
  metadata?: Record<string, unknown>;
  userId?: string;
  orgId?: string;
  source?: string;
  idempotencyKey?: string;
};

/** Durable approvals store backed by db-store (ticket 61 + 140). */
export function createApprovalsStore(db: DbStoreClient) {
  return {
    async create(input: CreateApprovalInput): Promise<Approval> {
      const idempotencyKey = input.idempotencyKey?.trim();
      const orgId = input.orgId?.trim();
      if (idempotencyKey && orgId) {
        const existing = await db.findByIdempotencyKey(orgId, idempotencyKey);
        if (existing) return existing;
      }

      const approval: Approval = {
        id: crypto.randomUUID(),
        title: input.title,
        ...(input.body !== undefined ? { body: input.body } : {}),
        ...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
        ...(input.userId ? { userId: input.userId } : {}),
        ...(orgId ? { orgId } : {}),
        ...(input.source?.trim() ? { source: input.source.trim() } : {}),
        ...(idempotencyKey ? { idempotencyKey } : {}),
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      return db.insert(approval);
    },

    async list(input?: {
      status?: ApprovalStatus;
      userId?: string;
    }): Promise<Approval[]> {
      return db.query({
        ...(input?.status ? { status: input.status } : {}),
        ...(input?.userId ? { userId: input.userId } : {}),
      });
    },

    async get(id: string): Promise<Approval | undefined> {
      return db.get(id);
    },

    async resolve(
      id: string,
      decision: 'approved' | 'rejected',
    ): Promise<Approval | undefined> {
      const existing = await db.get(id);
      if (!existing) return undefined;
      if (existing.status !== 'pending') return existing;
      const updated: Approval = {
        ...existing,
        status: decision,
        resolvedAt: new Date().toISOString(),
      };
      return db.update(updated);
    },
  };
}

export type ApprovalsStore = ReturnType<typeof createApprovalsStore>;
