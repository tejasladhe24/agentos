import { Pool } from 'pg';

export const DEFAULT_TEST_POSTGRES_URL =
  'postgres://agentos:agentos@127.0.0.1:5432/agentos';

export function resolveTestPostgresBaseUrl(): string {
  return (
    Bun.env.AGENT_OS_TEST_DATABASE_URL ||
    Bun.env.AGENT_OS_EXT_DB_STORE_DATABASE_URL ||
    Bun.env.AGENT_OS_EXT_AUTH_DB ||
    DEFAULT_TEST_POSTGRES_URL
  );
}

export type TestDatabase = {
  /** Connection URL pointing at the isolated temporary Postgres database. */
  url: string;
  /** Drop the temporary database (safe to call in `afterAll` / `finally`). */
  drop: () => Promise<void>;
};

function replaceDatabaseName(baseUrl: string, dbName: string): string {
  const parsed = new URL(baseUrl);
  parsed.pathname = `/${dbName}`;
  return parsed.toString();
}

/**
 * Provision a fresh Postgres database for one test suite so tests run in
 * isolation (and in parallel) without sharing tables.
 *
 * Requires a reachable Postgres server (locally: `docker compose up -d`).
 */
export async function createTestDatabase(
  prefix = 'agentos_test',
): Promise<TestDatabase> {
  const baseUrl = resolveTestPostgresBaseUrl();
  const safePrefix = prefix.toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const suffix = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const dbName = `${safePrefix}_${suffix}`.slice(0, 60);

  const admin = new Pool({ connectionString: baseUrl, max: 1 });
  try {
    await admin.query(`CREATE DATABASE "${dbName}"`);
  } finally {
    await admin.end();
  }

  return {
    url: replaceDatabaseName(baseUrl, dbName),
    drop: async () => {
      const cleanup = new Pool({ connectionString: baseUrl, max: 1 });
      try {
        await cleanup.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
      } finally {
        await cleanup.end();
      }
    },
  };
}
