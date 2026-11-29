/**
 * User impersonation (ticket 160).
 *
 * Swaps `session.userId` to the target while storing the actor on
 * `session.impersonatedBy`. Permission checks / UI resolve as the target;
 * stop restores the actor on the same session token.
 */

import { appendEntry } from '@agentos/core/api/audit';

import type { AuthContext } from './create-auth';
import { json, readJsonBody } from './http';
import { isSystemAdmin } from './operator-store';
import { isOrgAdminRole, ORG_ROLE_MEMBER } from './org-roles';
import { resolveActiveOrgId } from './org-store';

type AuthSession = NonNullable<
  Awaited<ReturnType<AuthContext['auth']['api']['getSession']>>
>;

export const IMPERSONATION_IDLE_SECONDS = 60 * 60;

export async function ensureImpersonationSchema(
  db: AuthContext['db'],
): Promise<void> {
  // Better Auth session table; column name matches admin plugin schema.
  await db.client.query(
    `ALTER TABLE session ADD COLUMN IF NOT EXISTS "impersonatedBy" TEXT`,
  );
}

type SessionRow = {
  id: string;
  token: string;
  userId: string;
  impersonatedBy: string | null;
};

async function loadSessionRow(
  db: AuthContext['db'],
  sessionId: string,
): Promise<SessionRow | null> {
  const result = await db.client.query<SessionRow>(
    `SELECT id, token, "userId" AS "userId", "impersonatedBy" AS "impersonatedBy"
     FROM session WHERE id = $1 LIMIT 1`,
    [sessionId],
  );
  return result.rows[0] ?? null;
}

/** Prefer DB column — Better Auth may omit unknown session fields until admin plugin is on. */
export async function readImpersonatedBy(
  ctx: AuthContext,
  session: AuthSession,
): Promise<string | null> {
  const fromSession = (session.session as { impersonatedBy?: unknown })
    .impersonatedBy;
  if (typeof fromSession === 'string' && fromSession.trim()) {
    return fromSession.trim();
  }
  const row = await loadSessionRow(ctx.db, session.session.id);
  const fromDb = row?.impersonatedBy;
  return typeof fromDb === 'string' && fromDb.trim() ? fromDb.trim() : null;
}

async function findUserById(
  db: AuthContext['db'],
  userId: string,
): Promise<{ id: string; email: string; name: string } | null> {
  const result = await db.client.query<{
    id: string;
    email: string;
    name: string;
  }>(`SELECT id, email, name FROM "user" WHERE id = $1 LIMIT 1`, [userId]);
  return result.rows[0] ?? null;
}

async function membershipRole(
  db: AuthContext['db'],
  orgId: string,
  userId: string,
): Promise<string | null> {
  const result = await db.client.query<{ role: string }>(
    `SELECT role FROM org_members WHERE org_id = $1 AND user_id = $2 LIMIT 1`,
    [orgId, userId],
  );
  return result.rows[0]?.role ?? null;
}

export type ImpersonationAuthz =
  | { ok: true; actorRole: 'system_admin' | 'org_admin'; orgId: string | null }
  | { ok: false; status: number; error: string };

/**
 * Authorization matrix (ticket 160):
 * - system_admin → any non–system_admin user
 * - org_admin → same-org org_member only
 * - org_member → never
 */
export async function assertCanImpersonate(
  ctx: AuthContext,
  actorUserId: string,
  targetUserId: string,
): Promise<ImpersonationAuthz> {
  if (actorUserId === targetUserId) {
    return { ok: false, status: 400, error: 'cannot impersonate yourself' };
  }

  const target = await findUserById(ctx.db, targetUserId);
  if (!target) {
    return { ok: false, status: 404, error: 'user not found' };
  }

  if (await isSystemAdmin(ctx.db, targetUserId)) {
    return { ok: false, status: 403, error: 'cannot impersonate system_admin' };
  }

  if (await isSystemAdmin(ctx.db, actorUserId)) {
    return { ok: true, actorRole: 'system_admin', orgId: null };
  }

  const actorOrgId = await resolveActiveOrgId(ctx.db, actorUserId);
  if (!actorOrgId) {
    return { ok: false, status: 403, error: 'forbidden' };
  }

  const actorRole = await membershipRole(ctx.db, actorOrgId, actorUserId);
  if (!actorRole || !isOrgAdminRole(actorRole)) {
    return { ok: false, status: 403, error: 'forbidden' };
  }

  const targetRole = await membershipRole(ctx.db, actorOrgId, targetUserId);
  if (targetRole !== ORG_ROLE_MEMBER) {
    return {
      ok: false,
      status: 403,
      error: 'org_admin may only impersonate org_member in the active org',
    };
  }

  return { ok: true, actorRole: 'org_admin', orgId: actorOrgId };
}

async function auditImpersonation(
  action: 'auth.impersonation.start' | 'auth.impersonation.stop',
  actorEmail: string,
  orgId: string | null,
  meta: Record<string, unknown>,
): Promise<void> {
  try {
    await appendEntry(
      {
        action,
        actor: actorEmail,
        resource:
          typeof meta.targetUserId === 'string' ? meta.targetUserId : '',
        meta,
      },
      Bun.env,
      orgId ? { orgId } : undefined,
    );
  } catch {
    // best-effort
  }
}

/** Clear BA session_data cookie so cached user identity is not stale. */
function clearSessionDataCookie(headers: Headers): void {
  headers.append(
    'set-cookie',
    'better-auth.session_data=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax',
  );
}

export async function handleImpersonationStart(
  ctx: AuthContext,
  request: Request,
  sessionPayload: (
    ctx: AuthContext,
    session: AuthSession,
  ) => Promise<Record<string, unknown>>,
): Promise<Response> {
  const session = await ctx.auth.api.getSession({ headers: request.headers });
  if (!session) {
    return json({ error: 'unauthenticated' }, { status: 401 });
  }
  if (await readImpersonatedBy(ctx, session)) {
    return json(
      { error: 'already impersonating; stop first' },
      { status: 409 },
    );
  }

  const body = await readJsonBody(request);
  const userId = typeof body?.userId === 'string' ? body.userId.trim() : '';
  if (!userId) {
    return json({ error: 'userId required' }, { status: 400 });
  }

  const authz = await assertCanImpersonate(ctx, session.user.id, userId);
  if (!authz.ok) {
    return json({ error: authz.error }, { status: authz.status });
  }

  const row = await loadSessionRow(ctx.db, session.session.id);
  if (!row) {
    return json({ error: 'session not found' }, { status: 500 });
  }

  await ctx.db.client.query(
    `UPDATE session
     SET "userId" = $1, "impersonatedBy" = $2
     WHERE id = $3`,
    [userId, session.user.id, session.session.id],
  );

  const next = await ctx.auth.api.getSession({ headers: request.headers });
  if (!next || next.user.id !== userId) {
    // Restore on failure
    await ctx.db.client.query(
      `UPDATE session SET "userId" = $1, "impersonatedBy" = NULL WHERE id = $2`,
      [session.user.id, session.session.id],
    );
    return json({ error: 'failed to start impersonation' }, { status: 500 });
  }

  const orgId = authz.orgId ?? (await resolveActiveOrgId(ctx.db, userId));
  await auditImpersonation(
    'auth.impersonation.start',
    session.user.email,
    orgId,
    {
      actorUserId: session.user.id,
      actorRole: authz.actorRole,
      targetUserId: userId,
      targetEmail: next.user.email,
      orgId,
    },
  );

  const outHeaders = new Headers();
  clearSessionDataCookie(outHeaders);
  return json(await sessionPayload(ctx, next), {
    status: 200,
    headers: outHeaders,
  });
}

export async function handleImpersonationStop(
  ctx: AuthContext,
  request: Request,
  sessionPayload: (
    ctx: AuthContext,
    session: AuthSession,
  ) => Promise<Record<string, unknown>>,
): Promise<Response> {
  const session = await ctx.auth.api.getSession({ headers: request.headers });
  if (!session) {
    return json({ error: 'unauthenticated' }, { status: 401 });
  }
  const actorUserId = await readImpersonatedBy(ctx, session);
  if (!actorUserId) {
    return json({ error: 'not impersonating' }, { status: 400 });
  }

  const targetUserId = session.user.id;
  const targetEmail = session.user.email;
  const actor = await findUserById(ctx.db, actorUserId);
  if (!actor) {
    return json({ error: 'actor user not found' }, { status: 500 });
  }

  await ctx.db.client.query(
    `UPDATE session
     SET "userId" = $1, "impersonatedBy" = NULL
     WHERE id = $2`,
    [actorUserId, session.session.id],
  );

  const next = await ctx.auth.api.getSession({ headers: request.headers });
  if (!next || next.user.id !== actorUserId) {
    return json({ error: 'failed to stop impersonation' }, { status: 500 });
  }

  const orgId = await resolveActiveOrgId(ctx.db, actorUserId);
  await auditImpersonation('auth.impersonation.stop', actor.email, orgId, {
    actorUserId,
    targetUserId,
    targetEmail,
    orgId,
  });

  const outHeaders = new Headers();
  clearSessionDataCookie(outHeaders);
  return json(await sessionPayload(ctx, next), {
    status: 200,
    headers: outHeaders,
  });
}

/** Block actor-only mutations while the cookie is an impersonation session. */
export async function rejectIfImpersonating(
  ctx: AuthContext,
  request: Request,
): Promise<Response | null> {
  const session = await ctx.auth.api.getSession({ headers: request.headers });
  if (!session) return null;
  if (!(await readImpersonatedBy(ctx, session))) return null;
  return json(
    { error: 'forbidden while impersonating; stop first' },
    { status: 403 },
  );
}
