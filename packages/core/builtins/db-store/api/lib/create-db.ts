import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import postgres from 'postgres';

import { UNSCOPED_ORG_ID } from './constants';
import { pgDocuments } from './schema';

export type Dialect = 'postgres';

export type CreateDbOptions = {
  /** Postgres connection URL (`postgres://…` or `postgresql://…`). */
  databaseUrl?: string;
};

export type PostgresDb = ReturnType<typeof drizzlePostgres>;

export type DbStoreContext = {
  dialect: 'postgres';
  db: PostgresDb;
  client: ReturnType<typeof postgres>;
  close: () => Promise<void>;
};

export function isPostgresUrl(url: string): boolean {
  return url.startsWith('postgres://') || url.startsWith('postgresql://');
}

async function ensurePostgresSchema(db: PostgresDb): Promise<void> {
  // Fresh installs: org-scoped PK from day one.
  await db.execute(
    sql.raw(`
    CREATE TABLE IF NOT EXISTS documents (
      collection TEXT NOT NULL,
      org_id TEXT NOT NULL DEFAULT '${UNSCOPED_ORG_ID}',
      id TEXT NOT NULL,
      data JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL,
      PRIMARY KEY (collection, org_id, id)
    )
  `),
  );

  // Migrate legacy tables that lack org_id.
  await db.execute(
    sql.raw(`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'documents' AND column_name = 'id'
      ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'documents' AND column_name = 'org_id'
      ) THEN
        ALTER TABLE documents ADD COLUMN org_id TEXT;
        UPDATE documents SET org_id = '${UNSCOPED_ORG_ID}' WHERE org_id IS NULL;
        ALTER TABLE documents ALTER COLUMN org_id SET NOT NULL;
        ALTER TABLE documents DROP CONSTRAINT IF EXISTS documents_pkey;
        ALTER TABLE documents ADD PRIMARY KEY (collection, org_id, id);
      END IF;
    END $$;
  `),
  );

  // Defense-in-depth RLS (app still filters in Drizzle). See builtins docs.
  await db.execute(sql`ALTER TABLE documents ENABLE ROW LEVEL SECURITY`);
  await db.execute(
    sql`DROP POLICY IF EXISTS documents_org_isolation ON documents`,
  );
  await db.execute(sql`
    CREATE POLICY documents_org_isolation ON documents
      USING (org_id = current_setting('app.current_org_id', true))
      WITH CHECK (org_id = current_setting('app.current_org_id', true))
  `);

  // Optional JSON indexes for common portfolio path filters (ticket 76).
  // Query still evaluates operators in-process; these help table scans / EXPLAIN
  // when apps add SQL-side predicates later. Safe to IF NOT EXISTS on every boot.
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS documents_data_gin
    ON documents USING GIN (data jsonb_path_ops)
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS documents_expiry_at_expr
    ON documents (collection, org_id, ((data->>'expiryAt')))
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS documents_created_at_meta
    ON documents (collection, org_id, created_at DESC)
  `);

  // Ticket 174: full-text search over JSON string values (org + collection scoped).
  await db.execute(
    sql.raw(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'documents' AND column_name = 'search_vector'
      ) THEN
        ALTER TABLE documents
          ADD COLUMN search_vector tsvector
          GENERATED ALWAYS AS (
            jsonb_to_tsvector('english', data, '["string"]')
          ) STORED;
      END IF;
    END $$;
  `),
  );
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS documents_search_vector_gin
    ON documents USING GIN (search_vector)
  `);
}

/** Set Postgres session GUC used by RLS for the remainder of the request. */
export async function setRequestOrgId(
  ctx: DbStoreContext,
  orgId: string,
): Promise<void> {
  await ctx.db.execute(
    sql`SELECT set_config('app.current_org_id', ${orgId}, true)`,
  );
}

/**
 * Open Drizzle-backed Postgres store. Sole process that may hold SQL drivers.
 * Customer APIs must use the HTTP client (ticket 22), not open drivers here.
 */
export async function createDb(
  options: CreateDbOptions = {},
): Promise<DbStoreContext> {
  const databaseUrl = options.databaseUrl?.trim();
  if (!databaseUrl || !isPostgresUrl(databaseUrl)) {
    throw new Error(
      'AGENT_OS_EXT_DB_STORE_DATABASE_URL must be a postgres:// or postgresql:// URL',
    );
  }

  const client = postgres(databaseUrl, { max: 4 });
  const db = drizzlePostgres(client, { schema: { documents: pgDocuments } });
  await ensurePostgresSchema(db);

  return {
    dialect: 'postgres',
    db,
    client,
    close: async () => {
      await client.end({ timeout: 5 });
    },
  };
}
