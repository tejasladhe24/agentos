import type { Approval } from '@agentos/core/api/hitl';
import type { OrgJoinHitlClient } from '@agentos/core/builtins/auth/api/lib/org-join-hitl';

/** In-memory HITL stub so auth tests never dial the real gateway. */
export function memoryOrgJoinHitl(): OrgJoinHitlClient {
  const store = new Map<string, Approval>();
  return {
    async createApproval(input) {
      const approval: Approval = {
        id: crypto.randomUUID(),
        title: input.title,
        ...(input.body !== undefined ? { body: input.body } : {}),
        ...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      store.set(approval.id, approval);
      return approval;
    },
    async listApprovals(status) {
      const all = [...store.values()];
      return status ? all.filter((a) => a.status === status) : all;
    },
    async getApproval(id) {
      const approval = store.get(id);
      if (!approval) throw new Error(`approval ${id} not found`);
      return approval;
    },
    async publishRequested() {
      // no-op in tests
    },
  };
}
