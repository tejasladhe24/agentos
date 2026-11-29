import type { Pool } from 'pg';

import {
  PERMISSION_ADMIN_ONLY,
  PERMISSION_AI_USE,
  PERMISSION_ALL,
  PERMISSION_AUDIT_READ,
  PERMISSION_EMAIL_READ,
  PERMISSION_EMAIL_SEND,
  PERMISSION_FILES_READ,
  PERMISSION_FILES_WRITE,
  PERMISSION_INTEGRATIONS_MANAGE,
  PERMISSION_ROLES_MANAGE,
  PERMISSION_SECRETS_READ,
  PERMISSION_SECRETS_WRITE,
  PUBLIC_TOKEN_ROLE,
  SYSTEM_ADMIN_ROLE,
} from './constants';
import {
  canonicalizeOrgMembershipRole,
  ORG_ROLE_MEMBER,
  ORG_ROLE_ORG_ADMIN,
  normalizeOrgRole,
} from './org-roles';

export type AuthDialect = 'postgres';

export type AuthDb = { dialect: 'postgres'; client: Pool };

export type RolePermissionRow = {
  role: string;
  permission: string;
};

/** Ensure RBAC tables exist on the shared auth connection. */
export async function ensureRbacSchema(db: AuthDb): Promise<void> {
  await db.client.query(`
    CREATE TABLE IF NOT EXISTS user_roles (
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      PRIMARY KEY (user_id, role)
    );
  `);
  await db.client.query(`
    CREATE TABLE IF NOT EXISTS role_permissions (
      role TEXT NOT NULL,
      permission TEXT NOT NULL,
      PRIMARY KEY (role, permission)
    );
  `);
}

/** Pre-155 TrustDesk / alias role names — never show or keep as identity. */
const LEGACY_ROLE_NAMES = [
  'operator',
  'admin',
  'owner',
  'member',
  'viewer',
  'reviewer',
  'sales',
] as const;

/**
 * Migrate legacy TrustDesk-shaped roles → fixed three-role model (ticket 155).
 * Idempotent: safe to run on every boot.
 */
export async function migrateLegacyRoles(db: AuthDb): Promise<void> {
  // Global: operator / admin → system_admin; drop other legacy globals
  await db.client.query(
    `INSERT INTO user_roles (user_id, role)
     SELECT DISTINCT user_id, $1
     FROM user_roles
     WHERE role = ANY($2::text[])
     ON CONFLICT DO NOTHING`,
    [SYSTEM_ADMIN_ROLE, ['operator', 'admin']],
  );
  await db.client.query(`DELETE FROM user_roles WHERE role = ANY($1::text[])`, [
    [...LEGACY_ROLE_NAMES],
  ]);

  // Org membership: owner/admin → org_admin; member/viewer/reviewer/sales → org_member
  await db.client.query(
    `UPDATE org_members SET role = $1
     WHERE role = ANY($2::text[])`,
    [ORG_ROLE_ORG_ADMIN, ['owner', 'admin']],
  );
  await db.client.query(
    `UPDATE org_members SET role = $1
     WHERE role = ANY($2::text[])`,
    [ORG_ROLE_MEMBER, ['member', 'viewer', 'reviewer', 'sales']],
  );

  // Invites use the same membership role strings
  await db.client.query(
    `UPDATE org_invites SET role = $1
     WHERE role = ANY($2::text[])`,
    [ORG_ROLE_ORG_ADMIN, ['owner', 'admin']],
  );
  await db.client.query(
    `UPDATE org_invites SET role = $1
     WHERE role = ANY($2::text[])`,
    [ORG_ROLE_MEMBER, ['member', 'viewer', 'reviewer', 'sales']],
  );

  // SSO default_role columns
  await db.client.query(
    `UPDATE org_sso_connections SET default_role = $1
     WHERE default_role = ANY($2::text[])`,
    [ORG_ROLE_ORG_ADMIN, ['owner', 'admin']],
  );
  await db.client.query(
    `UPDATE org_sso_connections SET default_role = $1
     WHERE default_role = ANY($2::text[])`,
    [ORG_ROLE_MEMBER, ['member', 'viewer', 'reviewer', 'sales']],
  );

  // Drop legacy portfolio / alias role_permissions rows (seeds re-add fixed ones)
  await db.client.query(
    `DELETE FROM role_permissions
     WHERE role = ANY($1::text[])`,
    [[...LEGACY_ROLE_NAMES]],
  );
}

const ADMIN_PERMISSIONS = [
  PERMISSION_ALL,
  PERMISSION_ADMIN_ONLY,
  PERMISSION_ROLES_MANAGE,
  PERMISSION_SECRETS_READ,
  PERMISSION_SECRETS_WRITE,
  PERMISSION_FILES_READ,
  PERMISSION_FILES_WRITE,
  PERMISSION_AUDIT_READ,
  PERMISSION_EMAIL_READ,
  PERMISSION_EMAIL_SEND,
  PERMISSION_INTEGRATIONS_MANAGE,
  PERMISSION_AI_USE,
] as const;

const MEMBER_PERMISSIONS = [
  'auth.session.read',
  PERMISSION_FILES_READ,
  PERMISSION_AUDIT_READ,
  PERMISSION_EMAIL_READ,
  PERMISSION_EMAIL_SEND,
  PERMISSION_AI_USE,
] as const;

/** Seed default role → permission rows (idempotent). */
export async function seedRolePermissions(db: AuthDb): Promise<void> {
  const rows: Array<[string, string]> = [];

  for (const role of [SYSTEM_ADMIN_ROLE, ORG_ROLE_ORG_ADMIN]) {
    for (const permission of ADMIN_PERMISSIONS) {
      rows.push([role, permission]);
    }
  }

  for (const permission of MEMBER_PERMISSIONS) {
    rows.push([ORG_ROLE_MEMBER, permission]);
  }

  // Public-link token claim — not a membership role; keep grants for checks.
  rows.push([PUBLIC_TOKEN_ROLE, 'auth.session.read']);

  for (const [role, permission] of rows) {
    await db.client.query(
      `INSERT INTO role_permissions (role, permission) VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [role, permission],
    );
  }
}

export async function assignUserRole(
  db: AuthDb,
  userId: string,
  role: string,
): Promise<void> {
  await db.client.query(
    `INSERT INTO user_roles (user_id, role) VALUES ($1, $2)
     ON CONFLICT DO NOTHING`,
    [userId, role],
  );
}

/** Global (platform) roles only — not org membership roles. */
export async function listGlobalRolesForUser(
  db: AuthDb,
  userId: string,
): Promise<string[]> {
  const result = await db.client.query<{ role: string }>(
    `SELECT role FROM user_roles WHERE user_id = $1`,
    [userId],
  );
  return result.rows.map((r) => {
    const role = r.role;
    if (role === 'operator' || role === 'admin') return SYSTEM_ADMIN_ROLE;
    return role;
  });
}

/**
 * Roles for permission checks / session.
 * When `orgId` is set, includes the org membership role plus global roles.
 */
export async function listRolesForUser(
  db: AuthDb,
  userId: string,
  orgId?: string | null,
): Promise<string[]> {
  const global = await listGlobalRolesForUser(db, userId);
  if (!orgId) {
    return [...new Set(global)];
  }

  const result = await db.client.query<{ role: string }>(
    `SELECT role FROM org_members WHERE org_id = $1 AND user_id = $2 LIMIT 1`,
    [orgId, userId],
  );
  const rawOrgRole = result.rows[0]?.role ?? null;

  if (!rawOrgRole) {
    return [...new Set(global)];
  }
  const canonical =
    canonicalizeOrgMembershipRole(rawOrgRole) ?? normalizeOrgRole(rawOrgRole);
  return [...new Set([canonical, ...global])];
}

/** True when any of the user's roles grants `permission` or `*`. */
export async function roleGrantsPermission(
  db: AuthDb,
  userId: string,
  permission: string,
  orgId?: string | null,
): Promise<boolean> {
  const roles = await listRolesForUser(db, userId, orgId);
  if (roles.length === 0) {
    return false;
  }

  const result = await db.client.query(
    `SELECT 1 AS ok
     FROM role_permissions
     WHERE role = ANY($1::text[])
       AND (permission = $2 OR permission = $3)
     LIMIT 1`,
    [roles, permission, PERMISSION_ALL],
  );
  return (result.rowCount ?? 0) > 0;
}

/**
 * Effective permission check (ticket 157):
 * role defaults ∪ permission-group grants for the active org.
 */
export async function userHasPermission(
  db: AuthDb,
  userId: string,
  permission: string,
  orgId?: string | null,
): Promise<boolean> {
  if (await roleGrantsPermission(db, userId, permission, orgId)) {
    return true;
  }
  if (!orgId) return false;
  const result = await db.client.query(
    `SELECT 1 AS ok
     FROM permission_group_members m
     JOIN permission_group_rules r ON r.group_id = m.group_id
     JOIN permission_groups g ON g.id = m.group_id
     WHERE m.user_id = $1
       AND g.org_id = $2
       AND (r.permission = $3 OR r.permission = $4)
     LIMIT 1`,
    [userId, orgId, permission, PERMISSION_ALL],
  );
  return (result.rowCount ?? 0) > 0;
}

/**
 * Union of role-default permissions and org group grants for a user.
 * When a role grants `*`, the list includes `*` (callers treat that as all).
 */
export async function listEffectivePermissions(
  db: AuthDb,
  userId: string,
  orgId?: string | null,
): Promise<string[]> {
  const roles = await listRolesForUser(db, userId, orgId);
  const granted = new Set<string>();
  if (roles.length > 0) {
    const result = await db.client.query<{ permission: string }>(
      `SELECT DISTINCT permission FROM role_permissions
       WHERE role = ANY($1::text[])
       ORDER BY permission ASC`,
      [roles],
    );
    for (const row of result.rows) granted.add(row.permission);
  }
  if (orgId) {
    const groupResult = await db.client.query<{ permission: string }>(
      `SELECT DISTINCT r.permission
       FROM permission_group_members m
       JOIN permission_group_rules r ON r.group_id = m.group_id
       JOIN permission_groups g ON g.id = m.group_id
       WHERE m.user_id = $1 AND g.org_id = $2
       ORDER BY r.permission ASC`,
      [userId, orgId],
    );
    for (const row of groupResult.rows) granted.add(row.permission);
  }
  return [...granted].sort();
}

/** List the role → permission catalog (all rows). */
export async function listRolePermissions(
  db: AuthDb,
): Promise<RolePermissionRow[]> {
  const result = await db.client.query<RolePermissionRow>(
    `SELECT role, permission FROM role_permissions ORDER BY role, permission`,
  );
  return result.rows;
}

/** Distinct role names in the catalog (legacy TrustDesk names hidden). */
export async function listRoles(db: AuthDb): Promise<string[]> {
  const legacy = new Set<string>(LEGACY_ROLE_NAMES);
  const rows = await listRolePermissions(db);
  return [
    ...new Set(rows.map((r) => r.role).filter((r) => !legacy.has(r))),
  ].sort();
}

/**
 * Replace all permissions for a role (idempotent full replace).
 * Empty `permissions` deletes the role's grants.
 */
export async function setRolePermissions(
  db: AuthDb,
  role: string,
  permissions: string[],
): Promise<void> {
  const trimmed = role.trim();
  if (!trimmed) {
    throw new Error('role required');
  }
  const unique = [
    ...new Set(permissions.map((p) => p.trim()).filter((p) => p.length > 0)),
  ];

  await db.client.query(`DELETE FROM role_permissions WHERE role = $1`, [
    trimmed,
  ]);
  for (const permission of unique) {
    await db.client.query(
      `INSERT INTO role_permissions (role, permission) VALUES ($1, $2)`,
      [trimmed, permission],
    );
  }
}

/** Delete all permission grants for a role (removes the role from the catalog). */
export async function deleteRole(db: AuthDb, role: string): Promise<boolean> {
  const trimmed = role.trim();
  if (!trimmed) return false;

  const result = await db.client.query(
    `DELETE FROM role_permissions WHERE role = $1`,
    [trimmed],
  );
  return (result.rowCount ?? 0) > 0;
}
