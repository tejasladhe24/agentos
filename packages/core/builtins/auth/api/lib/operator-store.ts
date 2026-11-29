import { OPERATOR_ROLE } from './constants';
import type { AuthDb } from './rbac-store';

/** True when the user holds the deployment-wide `operator` role. */
export async function isOperator(db: AuthDb, userId: string): Promise<boolean> {
  const result = await db.client.query(
    `SELECT 1 AS ok FROM user_roles WHERE user_id = $1 AND role = $2 LIMIT 1`,
    [userId, OPERATOR_ROLE],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function assignOperator(
  db: AuthDb,
  userId: string,
): Promise<void> {
  await db.client.query(
    `INSERT INTO user_roles (user_id, role) VALUES ($1, $2)
     ON CONFLICT DO NOTHING`,
    [userId, OPERATOR_ROLE],
  );
}

/**
 * Remove the operator role. Returns false when the user was not an operator,
 * or when they are the last remaining operator (cannot demote).
 */
export async function removeOperator(
  db: AuthDb,
  userId: string,
): Promise<boolean> {
  const count = await countOperators(db);
  if (count <= 1 && (await isOperator(db, userId))) {
    return false;
  }
  const result = await db.client.query(
    `DELETE FROM user_roles WHERE user_id = $1 AND role = $2`,
    [userId, OPERATOR_ROLE],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function countOperators(db: AuthDb): Promise<number> {
  const result = await db.client.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n FROM user_roles WHERE role = $1`,
    [OPERATOR_ROLE],
  );
  return Number(result.rows[0]?.n ?? 0);
}

/**
 * Ensure at least one operator exists.
 * Prefer `bootstrapEmail` when that user exists; otherwise the earliest user.
 */
export async function bootstrapOperators(
  db: AuthDb,
  options: { bootstrapEmail?: string } = {},
): Promise<string | null> {
  if ((await countOperators(db)) > 0) return null;

  const email = options.bootstrapEmail?.trim().toLowerCase();
  if (email) {
    const byEmail = await db.client.query<{ id: string }>(
      `SELECT id FROM "user" WHERE LOWER(email) = $1 LIMIT 1`,
      [email],
    );
    const id = byEmail.rows[0]?.id;
    if (id) {
      await assignOperator(db, id);
      return id;
    }
  }

  const first = await db.client.query<{ id: string }>(
    `SELECT id FROM "user" ORDER BY "createdAt" ASC NULLS LAST LIMIT 1`,
  );
  const id = first.rows[0]?.id;
  if (!id) return null;
  await assignOperator(db, id);
  return id;
}
