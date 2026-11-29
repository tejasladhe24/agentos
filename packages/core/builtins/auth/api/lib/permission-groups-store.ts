/**
 * Per-org permission groups (ticket 157).
 * Product/app grants live here — not in membership roles.
 */

import type { AuthDb } from './rbac-store';

export type PermissionGroup = {
  id: string;
  orgId: string;
  name: string;
  description: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

export type PermissionGroupDetail = PermissionGroup & {
  permissions: string[];
  memberUserIds: string[];
};

function nowIso(): string {
  return new Date().toISOString();
}

function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
}

/** Ensure permission-group tables exist (idempotent). */
export async function ensurePermissionGroupsSchema(db: AuthDb): Promise<void> {
  await db.client.query(`
    CREATE TABLE IF NOT EXISTS permission_groups (
      id TEXT NOT NULL PRIMARY KEY,
      org_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      created_by TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL
    );
  `);
  await db.client.query(`
    CREATE INDEX IF NOT EXISTS permission_groups_org_idx
      ON permission_groups (org_id);
  `);
  await db.client.query(`
    CREATE TABLE IF NOT EXISTS permission_group_rules (
      group_id TEXT NOT NULL,
      permission TEXT NOT NULL,
      PRIMARY KEY (group_id, permission)
    );
  `);
  await db.client.query(`
    CREATE TABLE IF NOT EXISTS permission_group_members (
      group_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      org_id TEXT NOT NULL,
      PRIMARY KEY (group_id, user_id)
    );
  `);
  await db.client.query(`
    CREATE INDEX IF NOT EXISTS permission_group_members_user_org_idx
      ON permission_group_members (user_id, org_id);
  `);
}

const GROUP_SELECT = `
  id,
  org_id AS "orgId",
  name,
  description,
  created_by AS "createdBy",
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

export async function listPermissionGroups(
  db: AuthDb,
  orgId: string,
): Promise<PermissionGroup[]> {
  const result = await db.client.query<PermissionGroup>(
    `SELECT ${GROUP_SELECT}
     FROM permission_groups
     WHERE org_id = $1
     ORDER BY name ASC`,
    [orgId],
  );
  return result.rows;
}

/** List groups with rules + member ids (Settings policy editor). */
export async function listPermissionGroupDetails(
  db: AuthDb,
  orgId: string,
): Promise<PermissionGroupDetail[]> {
  const groups = await listPermissionGroups(db, orgId);
  return Promise.all(
    groups.map(async (group) => {
      const [permissions, memberUserIds] = await Promise.all([
        listGroupPermissions(db, group.id),
        listGroupMemberIds(db, group.id),
      ]);
      return { ...group, permissions, memberUserIds };
    }),
  );
}

export async function getPermissionGroup(
  db: AuthDb,
  orgId: string,
  groupId: string,
): Promise<PermissionGroup | null> {
  const result = await db.client.query<PermissionGroup>(
    `SELECT ${GROUP_SELECT}
     FROM permission_groups
     WHERE id = $1 AND org_id = $2
     LIMIT 1`,
    [groupId, orgId],
  );
  return result.rows[0] ?? null;
}

export async function listGroupPermissions(
  db: AuthDb,
  groupId: string,
): Promise<string[]> {
  const result = await db.client.query<{ permission: string }>(
    `SELECT permission FROM permission_group_rules
     WHERE group_id = $1
     ORDER BY permission ASC`,
    [groupId],
  );
  return result.rows.map((r) => r.permission);
}

export async function listGroupMemberIds(
  db: AuthDb,
  groupId: string,
): Promise<string[]> {
  const result = await db.client.query<{ userId: string }>(
    `SELECT user_id AS "userId" FROM permission_group_members
     WHERE group_id = $1
     ORDER BY user_id ASC`,
    [groupId],
  );
  return result.rows.map((r) => r.userId);
}

export async function getPermissionGroupDetail(
  db: AuthDb,
  orgId: string,
  groupId: string,
): Promise<PermissionGroupDetail | null> {
  const group = await getPermissionGroup(db, orgId, groupId);
  if (!group) return null;
  const [permissions, memberUserIds] = await Promise.all([
    listGroupPermissions(db, groupId),
    listGroupMemberIds(db, groupId),
  ]);
  return { ...group, permissions, memberUserIds };
}

export async function createPermissionGroup(
  db: AuthDb,
  input: {
    orgId: string;
    name: string;
    description?: string | null;
    createdBy: string;
    permissions?: string[];
  },
): Promise<PermissionGroupDetail> {
  const name = input.name.trim();
  if (!name) throw new Error('name required');
  const id = newId('pg');
  const now = nowIso();
  const description = input.description?.trim() || null;

  await db.client.query(
    `INSERT INTO permission_groups (
      id, org_id, name, description, created_by, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [id, input.orgId, name, description, input.createdBy, now, now],
  );

  if (input.permissions?.length) {
    await setGroupPermissions(db, id, input.permissions);
  }

  const detail = await getPermissionGroupDetail(db, input.orgId, id);
  if (!detail) throw new Error('failed to create permission group');
  return detail;
}

export async function updatePermissionGroup(
  db: AuthDb,
  orgId: string,
  groupId: string,
  patch: { name?: string; description?: string | null },
): Promise<PermissionGroup | null> {
  const existing = await getPermissionGroup(db, orgId, groupId);
  if (!existing) return null;

  const name =
    typeof patch.name === 'string' ? patch.name.trim() : existing.name;
  if (!name) throw new Error('name required');
  const description =
    patch.description === undefined
      ? existing.description
      : patch.description === null
        ? null
        : patch.description.trim() || null;
  const now = nowIso();

  await db.client.query(
    `UPDATE permission_groups
     SET name = $1, description = $2, updated_at = $3
     WHERE id = $4 AND org_id = $5`,
    [name, description, now, groupId, orgId],
  );
  return getPermissionGroup(db, orgId, groupId);
}

export async function deletePermissionGroup(
  db: AuthDb,
  orgId: string,
  groupId: string,
): Promise<boolean> {
  const existing = await getPermissionGroup(db, orgId, groupId);
  if (!existing) return false;
  await db.client.query(
    `DELETE FROM permission_group_members WHERE group_id = $1`,
    [groupId],
  );
  await db.client.query(
    `DELETE FROM permission_group_rules WHERE group_id = $1`,
    [groupId],
  );
  await db.client.query(
    `DELETE FROM permission_groups WHERE id = $1 AND org_id = $2`,
    [groupId, orgId],
  );
  return true;
}

/** Full replace of group permission rules. */
export async function setGroupPermissions(
  db: AuthDb,
  groupId: string,
  permissions: string[],
): Promise<string[]> {
  const unique = [
    ...new Set(permissions.map((p) => p.trim()).filter((p) => p.length > 0)),
  ].sort();
  await db.client.query(
    `DELETE FROM permission_group_rules WHERE group_id = $1`,
    [groupId],
  );
  for (const permission of unique) {
    await db.client.query(
      `INSERT INTO permission_group_rules (group_id, permission) VALUES ($1, $2)`,
      [groupId, permission],
    );
  }
  await db.client.query(
    `UPDATE permission_groups SET updated_at = $1 WHERE id = $2`,
    [nowIso(), groupId],
  );
  return unique;
}

export async function addPermissionGroupMember(
  db: AuthDb,
  input: { orgId: string; groupId: string; userId: string },
): Promise<boolean> {
  const group = await getPermissionGroup(db, input.orgId, input.groupId);
  if (!group) return false;
  await db.client.query(
    `INSERT INTO permission_group_members (group_id, user_id, org_id)
     VALUES ($1, $2, $3)
     ON CONFLICT DO NOTHING`,
    [input.groupId, input.userId, input.orgId],
  );
  return true;
}

export async function removePermissionGroupMember(
  db: AuthDb,
  input: { orgId: string; groupId: string; userId: string },
): Promise<boolean> {
  const result = await db.client.query(
    `DELETE FROM permission_group_members
     WHERE group_id = $1 AND user_id = $2 AND org_id = $3`,
    [input.groupId, input.userId, input.orgId],
  );
  return (result.rowCount ?? 0) > 0;
}

/** Drop all group memberships for a user in an org (member removal cleanup). */
export async function removeUserFromAllPermissionGroups(
  db: AuthDb,
  orgId: string,
  userId: string,
): Promise<void> {
  await db.client.query(
    `DELETE FROM permission_group_members WHERE org_id = $1 AND user_id = $2`,
    [orgId, userId],
  );
}

/**
 * Permissions granted via groups for `(userId, orgId)`.
 * Empty when the user has no group memberships.
 */
export async function listGroupPermissionsForUser(
  db: AuthDb,
  userId: string,
  orgId: string,
): Promise<string[]> {
  const result = await db.client.query<{ permission: string }>(
    `SELECT DISTINCT r.permission
     FROM permission_group_members m
     JOIN permission_group_rules r ON r.group_id = m.group_id
     JOIN permission_groups g ON g.id = m.group_id
     WHERE m.user_id = $1 AND g.org_id = $2
     ORDER BY r.permission ASC`,
    [userId, orgId],
  );
  return result.rows.map((r) => r.permission);
}

/**
 * True when any of the user's org permission groups grants `permission` or `*`.
 */
export async function userHasGroupPermission(
  db: AuthDb,
  userId: string,
  permission: string,
  orgId: string,
  wildcard = '*',
): Promise<boolean> {
  const result = await db.client.query(
    `SELECT 1 AS ok
     FROM permission_group_members m
     JOIN permission_group_rules r ON r.group_id = m.group_id
     JOIN permission_groups g ON g.id = m.group_id
     WHERE m.user_id = $1
       AND g.org_id = $2
       AND (r.permission = $3 OR r.permission = $4)
     LIMIT 1`,
    [userId, orgId, permission, wildcard],
  );
  return (result.rowCount ?? 0) > 0;
}

/**
 * Parse optional `permissionGroupIds` from SSO `roleMappingJson`.
 * Shape: `{ "permissionGroupIds": ["pg_…"] }` (other keys ignored).
 */
export function parseSsoPermissionGroupIds(
  roleMappingJson: string | null | undefined,
): string[] {
  if (!roleMappingJson?.trim()) return [];
  try {
    const parsed = JSON.parse(roleMappingJson) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return [];
    }
    const raw = (parsed as { permissionGroupIds?: unknown }).permissionGroupIds;
    if (!Array.isArray(raw)) return [];
    const ids: string[] = [];
    for (const item of raw) {
      if (typeof item !== 'string') continue;
      const id = item.trim();
      if (id && !ids.includes(id)) ids.push(id);
    }
    return ids;
  } catch {
    return [];
  }
}

/** Assign listed groups to a user when each group belongs to `orgId`. */
export async function assignSsoPermissionGroups(
  db: AuthDb,
  orgId: string,
  userId: string,
  groupIds: string[],
): Promise<string[]> {
  const assigned: string[] = [];
  for (const groupId of groupIds) {
    const ok = await addPermissionGroupMember(db, { orgId, groupId, userId });
    if (ok) assigned.push(groupId);
  }
  return assigned;
}
