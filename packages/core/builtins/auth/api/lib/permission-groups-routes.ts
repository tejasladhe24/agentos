/**
 * HTTP handlers for per-org permission groups (ticket 157).
 */

import { appendEntry } from '@agentos/core/api/audit';

import type { AuthContext } from './create-auth';
import { json, readJsonBody } from './http';
import { isSystemAdmin } from './operator-store';
import {
  addPermissionGroupMember,
  createPermissionGroup,
  deletePermissionGroup,
  getPermissionGroup,
  getPermissionGroupDetail,
  listPermissionGroupDetails,
  removePermissionGroupMember,
  setGroupPermissions,
  updatePermissionGroup,
} from './permission-groups-store';
import {
  invalidateUserPermissionCache,
  invalidateUsersPermissionCache,
} from './invalidate-permission-cache';
import { listEffectivePermissions, userHasPermission } from './rbac-store';
import { isOrgMember, resolveActiveOrgId } from './org-store';
import { canOrgAdmin } from './tenancy-policy';
import { PERMISSION_ROLES_MANAGE } from './constants';

type AuthSession = NonNullable<
  Awaited<ReturnType<AuthContext['auth']['api']['getSession']>>
>;

async function requireSession(
  ctx: AuthContext,
  request: Request,
): Promise<AuthSession | null> {
  return ctx.auth.api.getSession({ headers: request.headers });
}

async function requireAuthenticatedOrg(
  ctx: AuthContext,
  request: Request,
): Promise<
  | { ok: true; session: AuthSession; orgId: string }
  | { ok: false; response: Response }
> {
  const session = await requireSession(ctx, request);
  if (!session) {
    return {
      ok: false,
      response: json({ error: 'unauthenticated' }, { status: 401 }),
    };
  }
  const orgId = await resolveActiveOrgId(ctx.db, session.user.id);
  if (!orgId) {
    return {
      ok: false,
      response: json({ error: 'forbidden' }, { status: 403 }),
    };
  }
  return { ok: true, session, orgId };
}

/** system_admin or org_admin with `roles` capability (+ auth.roles.manage). */
async function requireGroupAdmin(
  ctx: AuthContext,
  request: Request,
): Promise<
  | { ok: true; session: AuthSession; orgId: string }
  | { ok: false; response: Response }
> {
  const gate = await requireAuthenticatedOrg(ctx, request);
  if (!gate.ok) return gate;

  const operator = await isSystemAdmin(ctx.db, gate.session.user.id);
  const capabilityOk = await canOrgAdmin({
    db: ctx.db,
    userId: gate.session.user.id,
    orgId: gate.orgId,
    capability: 'roles',
    tenancy: ctx.tenancy,
    isOperator: operator,
  });
  if (!capabilityOk) {
    return {
      ok: false,
      response: json({ error: 'forbidden' }, { status: 403 }),
    };
  }

  const hasPerm = await userHasPermission(
    ctx.db,
    gate.session.user.id,
    PERMISSION_ROLES_MANAGE,
    gate.orgId,
  );
  // system_admin / org_admin seed includes auth.roles.manage (or *); keep the
  // explicit check so a stripped role catalog still denies.
  if (!hasPerm && !operator) {
    return {
      ok: false,
      response: json({ error: 'forbidden' }, { status: 403 }),
    };
  }

  return gate;
}

async function auditGroup(
  action: string,
  actor: string,
  orgId: string,
  resource: string,
  meta?: Record<string, unknown>,
): Promise<void> {
  try {
    await appendEntry({ action, actor, resource, meta }, Bun.env, { orgId });
  } catch {
    // best-effort
  }
}

export async function handleListPermissionGroups(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const gate = await requireAuthenticatedOrg(ctx, request);
  if (!gate.ok) return gate.response;
  const groups = await listPermissionGroupDetails(ctx.db, gate.orgId);
  return json({ orgId: gate.orgId, groups });
}

export async function handleCreatePermissionGroup(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const gate = await requireGroupAdmin(ctx, request);
  if (!gate.ok) return gate.response;
  const body = await readJsonBody(request);
  const name = typeof body?.name === 'string' ? body.name : '';
  const description =
    typeof body?.description === 'string' ? body.description : null;
  const permissions = Array.isArray(body?.permissions)
    ? body.permissions.filter((p): p is string => typeof p === 'string')
    : [];
  try {
    const group = await createPermissionGroup(ctx.db, {
      orgId: gate.orgId,
      name,
      description,
      createdBy: gate.session.user.id,
      permissions,
    });
    await auditGroup(
      'auth.permission_group.create',
      gate.session.user.email,
      gate.orgId,
      group.id,
      { name: group.name, permissions: group.permissions },
    );
    return json({ group }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'create permission group failed';
    return json({ error: message }, { status: 400 });
  }
}

export async function handleGetPermissionGroup(
  ctx: AuthContext,
  request: Request,
  path: string,
): Promise<Response> {
  const gate = await requireAuthenticatedOrg(ctx, request);
  if (!gate.ok) return gate.response;
  const groupId = decodeURIComponent(
    path.slice('/permission-groups/'.length),
  ).trim();
  if (!groupId || groupId.includes('/')) {
    return json({ error: 'group id required' }, { status: 400 });
  }
  const group = await getPermissionGroupDetail(ctx.db, gate.orgId, groupId);
  if (!group) {
    return json({ error: 'group not found' }, { status: 404 });
  }
  return json({ group });
}

export async function handleUpdatePermissionGroup(
  ctx: AuthContext,
  request: Request,
  path: string,
): Promise<Response> {
  const gate = await requireGroupAdmin(ctx, request);
  if (!gate.ok) return gate.response;
  const groupId = decodeURIComponent(
    path.slice('/permission-groups/'.length),
  ).trim();
  if (!groupId || groupId.includes('/')) {
    return json({ error: 'group id required' }, { status: 400 });
  }
  const body = await readJsonBody(request);
  const patch: { name?: string; description?: string | null } = {};
  if (typeof body?.name === 'string') patch.name = body.name;
  if (body && 'description' in body) {
    patch.description =
      typeof body.description === 'string' ? body.description : null;
  }
  try {
    const group = await updatePermissionGroup(
      ctx.db,
      gate.orgId,
      groupId,
      patch,
    );
    if (!group) {
      return json({ error: 'group not found' }, { status: 404 });
    }
    await auditGroup(
      'auth.permission_group.update',
      gate.session.user.email,
      gate.orgId,
      group.id,
      { name: group.name },
    );
    return json({ group });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'update permission group failed';
    return json({ error: message }, { status: 400 });
  }
}

export async function handleDeletePermissionGroup(
  ctx: AuthContext,
  request: Request,
  path: string,
): Promise<Response> {
  const gate = await requireGroupAdmin(ctx, request);
  if (!gate.ok) return gate.response;
  const groupId = decodeURIComponent(
    path.slice('/permission-groups/'.length),
  ).trim();
  if (!groupId || groupId.includes('/')) {
    return json({ error: 'group id required' }, { status: 400 });
  }
  const before = await getPermissionGroupDetail(ctx.db, gate.orgId, groupId);
  const deleted = await deletePermissionGroup(ctx.db, gate.orgId, groupId);
  if (!deleted) {
    return json({ error: 'group not found' }, { status: 404 });
  }
  await invalidateUsersPermissionCache(
    ctx,
    gate.orgId,
    before?.memberUserIds ?? [],
  );
  await auditGroup(
    'auth.permission_group.delete',
    gate.session.user.email,
    gate.orgId,
    groupId,
  );
  return json({ deleted: groupId });
}

export async function handleSetPermissionGroupRules(
  ctx: AuthContext,
  request: Request,
  path: string,
): Promise<Response> {
  const gate = await requireGroupAdmin(ctx, request);
  if (!gate.ok) return gate.response;
  const groupId = decodeURIComponent(
    path.slice('/permission-groups/'.length, -'/permissions'.length),
  ).trim();
  if (!groupId) {
    return json({ error: 'group id required' }, { status: 400 });
  }
  const existing = await getPermissionGroup(ctx.db, gate.orgId, groupId);
  if (!existing) {
    return json({ error: 'group not found' }, { status: 404 });
  }
  const body = await readJsonBody(request);
  const permissions = Array.isArray(body?.permissions)
    ? body.permissions.filter((p): p is string => typeof p === 'string')
    : null;
  if (!permissions) {
    return json({ error: 'permissions array required' }, { status: 400 });
  }
  const next = await setGroupPermissions(ctx.db, groupId, permissions);
  const group = await getPermissionGroupDetail(ctx.db, gate.orgId, groupId);
  await invalidateUsersPermissionCache(
    ctx,
    gate.orgId,
    group?.memberUserIds ?? [],
  );
  await auditGroup(
    'auth.permission_group.permissions',
    gate.session.user.email,
    gate.orgId,
    groupId,
    { permissions: next },
  );
  return json({ group });
}

export async function handleAddPermissionGroupMember(
  ctx: AuthContext,
  request: Request,
  path: string,
): Promise<Response> {
  const gate = await requireGroupAdmin(ctx, request);
  if (!gate.ok) return gate.response;
  const groupId = decodeURIComponent(
    path.slice('/permission-groups/'.length, -'/members'.length),
  ).trim();
  if (!groupId) {
    return json({ error: 'group id required' }, { status: 400 });
  }
  const body = await readJsonBody(request);
  const userId = typeof body?.userId === 'string' ? body.userId.trim() : '';
  if (!userId) {
    return json({ error: 'userId required' }, { status: 400 });
  }
  if (!(await isOrgMember(ctx.db, userId, gate.orgId))) {
    return json({ error: 'user is not an org member' }, { status: 400 });
  }
  const ok = await addPermissionGroupMember(ctx.db, {
    orgId: gate.orgId,
    groupId,
    userId,
  });
  if (!ok) {
    return json({ error: 'group not found' }, { status: 404 });
  }
  await invalidateUserPermissionCache(ctx, userId, gate.orgId);
  await auditGroup(
    'auth.permission_group.member_add',
    gate.session.user.email,
    gate.orgId,
    groupId,
    { userId },
  );
  const group = await getPermissionGroupDetail(ctx.db, gate.orgId, groupId);
  return json({ group });
}

export async function handleRemovePermissionGroupMember(
  ctx: AuthContext,
  request: Request,
  path: string,
): Promise<Response> {
  const gate = await requireGroupAdmin(ctx, request);
  if (!gate.ok) return gate.response;
  // /permission-groups/:id/members/:userId
  const rest = path.slice('/permission-groups/'.length);
  const parts = rest.split('/');
  if (parts.length !== 3 || parts[1] !== 'members') {
    return json({ error: 'invalid path' }, { status: 400 });
  }
  const groupId = decodeURIComponent(parts[0]!).trim();
  const userId = decodeURIComponent(parts[2]!).trim();
  if (!groupId || !userId) {
    return json({ error: 'group id and userId required' }, { status: 400 });
  }
  const existing = await getPermissionGroup(ctx.db, gate.orgId, groupId);
  if (!existing) {
    return json({ error: 'group not found' }, { status: 404 });
  }
  const removed = await removePermissionGroupMember(ctx.db, {
    orgId: gate.orgId,
    groupId,
    userId,
  });
  if (!removed) {
    return json({ error: 'member not in group' }, { status: 404 });
  }
  await invalidateUserPermissionCache(ctx, userId, gate.orgId);
  await auditGroup(
    'auth.permission_group.member_remove',
    gate.session.user.email,
    gate.orgId,
    groupId,
    { userId },
  );
  const group = await getPermissionGroupDetail(ctx.db, gate.orgId, groupId);
  return json({ group });
}

/** Effective permissions for self, or `?userId=` when group-admin. */
export async function handleEffectivePermissions(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const gate = await requireAuthenticatedOrg(ctx, request);
  if (!gate.ok) return gate.response;

  const url = new URL(request.url);
  const requestedUserId = url.searchParams.get('userId')?.trim() || null;
  let userId = gate.session.user.id;

  if (requestedUserId && requestedUserId !== userId) {
    const admin = await requireGroupAdmin(ctx, request);
    if (!admin.ok) return admin.response;
    if (!(await isOrgMember(ctx.db, requestedUserId, gate.orgId))) {
      return json({ error: 'user is not an org member' }, { status: 400 });
    }
    userId = requestedUserId;
  }

  const permissions = await listEffectivePermissions(
    ctx.db,
    userId,
    gate.orgId,
  );
  return json({ orgId: gate.orgId, userId, permissions });
}

export function matchPermissionGroupPath(path: string): boolean {
  if (!path.startsWith('/permission-groups/')) return false;
  const rest = path.slice('/permission-groups/'.length);
  return rest.length > 0 && !rest.includes('/');
}

export function matchPermissionGroupPermissionsPath(path: string): boolean {
  return (
    path.startsWith('/permission-groups/') && path.endsWith('/permissions')
  );
}

export function matchPermissionGroupMembersPath(path: string): boolean {
  if (!path.startsWith('/permission-groups/')) return false;
  const rest = path.slice('/permission-groups/'.length);
  const parts = rest.split('/');
  return parts.length === 2 && parts[1] === 'members' && parts[0]!.length > 0;
}

export function matchPermissionGroupMemberPath(path: string): boolean {
  if (!path.startsWith('/permission-groups/')) return false;
  const rest = path.slice('/permission-groups/'.length);
  const parts = rest.split('/');
  return (
    parts.length === 3 &&
    parts[1] === 'members' &&
    parts[0]!.length > 0 &&
    parts[2]!.length > 0
  );
}
