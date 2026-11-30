/**
 * Domain join requests ride the platform HITL Approvals queue (ticket 121).
 * Auth creates an approval with `metadata.kind = auth.org_join`; org admins
 * resolve it in Approvals; auth watches `hitl.resolved` and adds/invites.
 */

import {
  EVENTS_SERVICE_TOKEN_ENV,
  eventsServiceHeaders,
  publish,
  subscribeUrl,
} from '@agentos/core/api/events';
import { jsonFetch, type EnvMap } from '@agentos/core/api/http';
import {
  createApproval,
  getApproval,
  listApprovals,
  resolveHitlApiBase,
  type Approval,
  type CreateApprovalInput,
} from '@agentos/core/api/hitl';
import { checkSeatLimit, createDbPlansStore } from '@agentos/core/plans';

import type { AuthContext } from './create-auth';
import { buildInviteUrl, renderOrgInviteEmail } from './email-verification';
import { ORG_ROLE_MEMBER } from './org-roles';
import {
  addOrgMember,
  createOrgInvite,
  findUserByEmail,
  getOrganization,
  isOrgMember,
  listOrgMembers,
} from './org-store';

/** Stable metadata discriminator for org-join HITL approvals. */
export const ORG_JOIN_APPROVAL_KIND = 'auth.org_join';

export type OrgJoinApprovalMeta = {
  kind: typeof ORG_JOIN_APPROVAL_KIND;
  /** Displayed as "via …" on Approvals cards. */
  source: string;
  orgId: string;
  orgName: string;
  userId: string;
  email: string;
};

export type PendingOrgJoin = {
  id: string;
  orgId: string;
  orgName: string;
  status: string;
};

export type OrgJoinHitlClient = {
  createApproval: (
    input: CreateApprovalInput,
    env?: EnvMap,
  ) => Promise<Approval>;
  listApprovals: (
    status?: 'pending' | 'approved' | 'rejected',
    env?: EnvMap,
  ) => Promise<Approval[]>;
  getApproval: (id: string, env?: EnvMap) => Promise<Approval>;
  /** Soft-fail org-scoped live refresh for Approvals pages. */
  publishRequested?: (
    payload: { approvalId: string; title: string },
    orgId: string,
  ) => Promise<void>;
};

const DEFAULT_HITL: OrgJoinHitlClient = {
  createApproval,
  listApprovals,
  getApproval,
  async publishRequested(payload) {
    try {
      // Platform-scoped: events outbox rejects tenant orgId on platform collections.
      await publish('hitl.requested', payload);
    } catch (error) {
      console.warn(
        '[agentos auth] hitl.requested publish for org join failed',
        error,
      );
    }
  },
};

function hitlOf(ctx: AuthContext): OrgJoinHitlClient {
  return ctx.orgJoinHitl ?? DEFAULT_HITL;
}

export function parseOrgJoinMeta(
  metadata: Record<string, unknown> | undefined,
): OrgJoinApprovalMeta | null {
  if (!metadata || metadata.kind !== ORG_JOIN_APPROVAL_KIND) return null;
  const orgId = typeof metadata.orgId === 'string' ? metadata.orgId.trim() : '';
  const orgName =
    typeof metadata.orgName === 'string' ? metadata.orgName.trim() : '';
  const userId =
    typeof metadata.userId === 'string' ? metadata.userId.trim() : '';
  const email =
    typeof metadata.email === 'string'
      ? metadata.email.trim().toLowerCase()
      : '';
  if (!orgId || !userId || !email) return null;
  return {
    kind: ORG_JOIN_APPROVAL_KIND,
    source:
      typeof metadata.source === 'string' && metadata.source.trim()
        ? metadata.source.trim()
        : 'Org join',
    orgId,
    orgName: orgName || orgId,
    userId,
    email,
  };
}

export async function findPendingOrgJoinForUser(
  ctx: AuthContext,
  userId: string,
): Promise<PendingOrgJoin | null> {
  let approvals: Approval[];
  try {
    approvals = await hitlOf(ctx).listApprovals('pending');
  } catch (error) {
    console.warn('[agentos auth] list org-join approvals failed', error);
    return null;
  }
  for (const approval of approvals) {
    const meta = parseOrgJoinMeta(approval.metadata);
    if (!meta || meta.userId !== userId) continue;
    return {
      id: approval.id,
      orgId: meta.orgId,
      orgName: meta.orgName,
      status: approval.status,
    };
  }
  return null;
}

export async function createOrgJoinApproval(
  ctx: AuthContext,
  input: {
    orgId: string;
    orgName: string;
    userId: string;
    email: string;
  },
): Promise<Approval> {
  const client = hitlOf(ctx);
  const email = input.email.trim().toLowerCase();

  // Reuse an existing pending request for the same user + org.
  try {
    const pending = await client.listApprovals('pending');
    for (const approval of pending) {
      const meta = parseOrgJoinMeta(approval.metadata);
      if (meta && meta.userId === input.userId && meta.orgId === input.orgId) {
        return approval;
      }
    }
  } catch {
    // Fall through and attempt create.
  }

  const metadata: OrgJoinApprovalMeta = {
    kind: ORG_JOIN_APPROVAL_KIND,
    source: 'Org join',
    orgId: input.orgId,
    orgName: input.orgName,
    userId: input.userId,
    email,
  };

  const approval = await client.createApproval({
    title: `${email} requested to join ${input.orgName}`,
    body: `${email} wants to join ${input.orgName} as a member.`,
    metadata: { ...metadata },
  });

  await client.publishRequested?.(
    { approvalId: approval.id, title: approval.title },
    input.orgId,
  );

  return approval;
}

/**
 * Side effect after HITL resolve: approved → add member or invite;
 * rejected → no-op (request already closed in HITL).
 */
export async function applyOrgJoinApproval(
  ctx: AuthContext,
  approval: Approval,
): Promise<'added' | 'invited' | 'already_member' | 'ignored' | 'rejected'> {
  const meta = parseOrgJoinMeta(approval.metadata);
  if (!meta) return 'ignored';

  if (approval.status === 'rejected') return 'rejected';
  if (approval.status !== 'approved') return 'ignored';

  if (await isOrgMember(ctx.db, meta.userId, meta.orgId)) {
    return 'already_member';
  }

  try {
    const members = await listOrgMembers(ctx.db, meta.orgId);
    const seat = await checkSeatLimit(
      createDbPlansStore(),
      meta.orgId,
      members.length,
      1,
    );
    if (!seat.ok) {
      console.warn(
        `[agentos auth] org-join blocked for ${meta.orgId}: ${seat.message}`,
      );
      return 'ignored';
    }
  } catch {
    // plans unavailable — do not block join
  }

  const existingUser = await findUserByEmail(ctx.db, meta.email);
  if (existingUser) {
    await addOrgMember(ctx.db, meta.orgId, existingUser.id, ORG_ROLE_MEMBER);
    return 'added';
  }

  const invite = await createOrgInvite(ctx.db, {
    orgId: meta.orgId,
    email: meta.email,
    role: ORG_ROLE_MEMBER,
    invitedBy: 'org-join-hitl',
  });
  if (ctx.emailConfigured) {
    try {
      const org = await getOrganization(ctx.db, meta.orgId);
      await ctx.sendEmail(
        renderOrgInviteEmail({
          to: meta.email,
          url: buildInviteUrl(ctx.appOrigin, invite.id),
          orgName: org?.name ?? meta.orgName,
          role: ORG_ROLE_MEMBER,
          invitedBy: 'Organization admin',
        }),
      );
    } catch (error) {
      console.warn(
        `[agentos auth] org-join invite email to ${meta.email} failed`,
        error,
      );
    }
  }
  return 'invited';
}

/**
 * Load an approval for the org-join watcher. Prefer the shared service token so
 * user-scoped approvals (invoice payout, etc.) are readable; `applyOrgJoinApproval`
 * ignores anything that is not `auth.org_join`.
 */
export async function fetchApprovalForOrgJoinWatch(
  approvalId: string,
  env: EnvMap,
  client: OrgJoinHitlClient = DEFAULT_HITL,
): Promise<Approval> {
  if (env[EVENTS_SERVICE_TOKEN_ENV]?.trim()) {
    const base = resolveHitlApiBase(env);
    return jsonFetch<Approval>(
      `${base}/approvals/${encodeURIComponent(approvalId)}`,
      { method: 'GET', headers: eventsServiceHeaders(env) },
      'hitl getApproval',
    );
  }
  return client.getApproval(approvalId, env);
}

/**
 * Service SSE watcher: on `hitl.resolved`, fetch approval and apply join.
 * Returns an abort handle (same pattern as integrations watch).
 */
export function watchOrgJoinApprovals(
  ctx: AuthContext,
  options: {
    env?: EnvMap;
    signal?: AbortSignal;
    reconnectMs?: number;
  } = {},
): void {
  const env = options.env ?? Bun.env;
  const url = subscribeUrl('hitl.resolved', env);
  const reconnectMs = options.reconnectMs ?? 5_000;
  const client = hitlOf(ctx);

  const run = async (): Promise<void> => {
    while (!options.signal?.aborted) {
      try {
        const res = await fetch(url, {
          headers: eventsServiceHeaders(env),
          signal: options.signal,
        });
        if (res.ok && res.body) {
          const decoder = new TextDecoder();
          let buffer = '';
          const reader = res.body.getReader();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let idx: number;
            while ((idx = buffer.indexOf('\n\n')) >= 0) {
              const frame = buffer.slice(0, idx);
              buffer = buffer.slice(idx + 2);
              for (const line of frame.split('\n')) {
                if (!line.startsWith('data:')) continue;
                try {
                  const msg = JSON.parse(line.slice(5).trim()) as {
                    topic?: string;
                    payload?: { approvalId?: string };
                  };
                  if (msg.topic !== 'hitl.resolved') continue;
                  const approvalId = msg.payload?.approvalId;
                  if (typeof approvalId !== 'string' || !approvalId) continue;
                  const approval = await fetchApprovalForOrgJoinWatch(
                    approvalId,
                    env,
                    client,
                  );
                  await applyOrgJoinApproval(ctx, approval);
                } catch (error) {
                  console.warn(
                    '[agentos auth] org-join hitl.resolved handler failed',
                    error,
                  );
                }
              }
            }
          }
        }
      } catch {
        // reconnect below
      }
      if (options.signal?.aborted) return;
      await Bun.sleep(reconnectMs);
    }
  };
  void run();
}
