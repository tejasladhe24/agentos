import type { AuthDb } from './rbac-store';

/** Marker row: the one-time backfill that grandfathers pre-existing accounts. */
const BACKFILL_KEY = 'email_verification_backfill_v1';

/** Plain-text auth email handed to the injected sender. */
export type AuthEmailMessage = {
  to: string;
  subject: string;
  body: string;
};

export type SendAuthEmail = (message: AuthEmailMessage) => Promise<void>;

/**
 * Verification link on the Shell origin. The gateway proxies `/api/ext/auth/*`
 * to the auth builtin, so the browser never has to reach `baseURL` directly.
 * `callbackURL` sends the browser to the app root after verification.
 */
export function buildVerificationUrl(appOrigin: string, token: string): string {
  const origin = appOrigin.replace(/\/+$/, '');
  const params = new URLSearchParams({ token, callbackURL: `${origin}/` });
  return `${origin}/api/ext/auth/verify-email?${params.toString()}`;
}

export function renderVerificationEmail(input: {
  to: string;
  url: string;
  appName?: string;
}): AuthEmailMessage {
  const appName = input.appName ?? 'AgentOS';
  return {
    to: input.to,
    subject: `Verify your email for ${appName}`,
    body: [
      `Confirm your email address to finish creating your ${appName} account.`,
      '',
      input.url,
      '',
      'If you did not sign up, you can ignore this email.',
    ].join('\n'),
  };
}

/** Reset link on the Shell origin (the `/reset-password` public page reads `token`). */
export function buildPasswordResetUrl(
  appOrigin: string,
  token: string,
): string {
  const origin = appOrigin.replace(/\/+$/, '');
  return `${origin}/reset-password?token=${encodeURIComponent(token)}`;
}

export function renderPasswordResetEmail(input: {
  to: string;
  url: string;
  appName?: string;
}): AuthEmailMessage {
  const appName = input.appName ?? 'AgentOS';
  return {
    to: input.to,
    subject: `Reset your ${appName} password`,
    body: [
      `Use this link to choose a new ${appName} password:`,
      '',
      input.url,
      '',
      'If you did not ask for a reset, you can ignore this email. Your password will not change.',
    ].join('\n'),
  };
}

/** Mark one user verified (demo seed users, backfill). */
export async function markEmailVerified(
  db: AuthDb,
  userId: string,
): Promise<void> {
  if (db.dialect === 'sqlite') {
    db.client
      .prepare(`UPDATE user SET emailVerified = 1 WHERE id = ?`)
      .run(userId);
    return;
  }
  await db.client.query(
    `UPDATE "user" SET "emailVerified" = true WHERE id = $1`,
    [userId],
  );
}

/**
 * Accounts created before verification existed have `emailVerified = false`.
 * Without this they could never sign in once the check is on, so mark them
 * verified exactly once. The marker row makes restarts a no-op.
 */
export async function backfillEmailVerification(db: AuthDb): Promise<boolean> {
  const now = new Date().toISOString();

  if (db.dialect === 'sqlite') {
    db.client.exec(`
      CREATE TABLE IF NOT EXISTS agentos_auth_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
    return db.client.transaction(() => {
      const marker = db.client
        .prepare(
          `INSERT OR IGNORE INTO agentos_auth_meta (key, value) VALUES (?, ?)`,
        )
        .run(BACKFILL_KEY, now);
      if (marker.changes === 0) return false;
      db.client
        .prepare(`UPDATE user SET emailVerified = 1 WHERE emailVerified = 0`)
        .run();
      return true;
    })();
  }

  await db.client.query(`
    CREATE TABLE IF NOT EXISTS agentos_auth_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
  const marker = await db.client.query(
    `INSERT INTO agentos_auth_meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING`,
    [BACKFILL_KEY, now],
  );
  if (marker.rowCount === 0) return false;
  await db.client.query(
    `UPDATE "user" SET "emailVerified" = true WHERE "emailVerified" = false`,
  );
  return true;
}
