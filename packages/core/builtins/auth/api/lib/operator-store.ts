import { SYSTEM_ADMIN_ROLE } from './constants';
import type { AuthDb } from './rbac-store';

/** Legacy global role names that map to `system_admin` (ticket 155). */
const SYSTEM_ADMIN_ALIASES = ['system_admin', 'operator', 'admin'] as const;

/** True when the user holds the deployment-wide `system_admin` role. */
export async function isSystemAdmin(
  db: AuthDb,
  userId: string,
): Promise<boolean> {
  const result = await db.client.query(
    `SELECT 1 AS ok FROM user_roles
     WHERE user_id = $1 AND role = ANY($2::text[])
     LIMIT 1`,
    [userId, [...SYSTEM_ADMIN_ALIASES]],
  );
  return (result.rowCount ?? 0) > 0;
}

/**
 * @deprecated Use `isSystemAdmin` (ticket 155). Same semantics.
 */
export async function isOperator(db: AuthDb, userId: string): Promise<boolean> {
  return isSystemAdmin(db, userId);
}

export async function assignSystemAdmin(
  db: AuthDb,
  userId: string,
): Promise<void> {
  await db.client.query(
    `INSERT INTO user_roles (user_id, role) VALUES ($1, $2)
     ON CONFLICT DO NOTHING`,
    [userId, SYSTEM_ADMIN_ROLE],
  );
}

/**
 * @deprecated Use `assignSystemAdmin` (ticket 155).
 */
export async function assignOperator(
  db: AuthDb,
  userId: string,
): Promise<void> {
  return assignSystemAdmin(db, userId);
}

/**
 * Remove the system_admin role. Returns false when the user was not a
 * system admin, or when they are the last remaining one (cannot demote).
 */
export async function removeSystemAdmin(
  db: AuthDb,
  userId: string,
): Promise<boolean> {
  const count = await countSystemAdmins(db);
  if (count <= 1 && (await isSystemAdmin(db, userId))) {
    return false;
  }
  const result = await db.client.query(
    `DELETE FROM user_roles
     WHERE user_id = $1 AND role = ANY($2::text[])`,
    [userId, [...SYSTEM_ADMIN_ALIASES]],
  );
  return (result.rowCount ?? 0) > 0;
}

/**
 * @deprecated Use `removeSystemAdmin` (ticket 155).
 */
export async function removeOperator(
  db: AuthDb,
  userId: string,
): Promise<boolean> {
  return removeSystemAdmin(db, userId);
}

export async function countSystemAdmins(db: AuthDb): Promise<number> {
  const result = await db.client.query<{ n: string }>(
    `SELECT COUNT(DISTINCT user_id)::text AS n
     FROM user_roles
     WHERE role = ANY($1::text[])`,
    [[...SYSTEM_ADMIN_ALIASES]],
  );
  return Number(result.rows[0]?.n ?? 0);
}

/**
 * @deprecated Use `countSystemAdmins` (ticket 155).
 */
export async function countOperators(db: AuthDb): Promise<number> {
  return countSystemAdmins(db);
}

/**
 * Ensure at least one system_admin exists.
 * Prefer `bootstrapEmail` when that user exists; otherwise the earliest user.
 */
export async function bootstrapSystemAdmins(
  db: AuthDb,
  options: { bootstrapEmail?: string } = {},
): Promise<string | null> {
  if ((await countSystemAdmins(db)) > 0) return null;

  const email = options.bootstrapEmail?.trim().toLowerCase();
  if (email) {
    const byEmail = await db.client.query<{ id: string }>(
      `SELECT id FROM "user" WHERE LOWER(email) = $1 LIMIT 1`,
      [email],
    );
    const id = byEmail.rows[0]?.id;
    if (id) {
      await assignSystemAdmin(db, id);
      return id;
    }
  }

  const first = await db.client.query<{ id: string }>(
    `SELECT id FROM "user" ORDER BY "createdAt" ASC NULLS LAST LIMIT 1`,
  );
  const id = first.rows[0]?.id;
  if (!id) return null;
  await assignSystemAdmin(db, id);
  return id;
}

/**
 * @deprecated Use `bootstrapSystemAdmins` (ticket 155).
 */
export async function bootstrapOperators(
  db: AuthDb,
  options: { bootstrapEmail?: string } = {},
): Promise<string | null> {
  return bootstrapSystemAdmins(db, options);
}
