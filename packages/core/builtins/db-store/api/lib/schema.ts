import {
  jsonb,
  pgTable,
  primaryKey as pgPrimaryKey,
  text as pgText,
  timestamp,
} from 'drizzle-orm/pg-core';

/** Postgres `documents` — JSON stored as jsonb; org-scoped PK. */
export const pgDocuments = pgTable(
  'documents',
  {
    collection: pgText('collection').notNull(),
    orgId: pgText('org_id').notNull(),
    id: pgText('id').notNull(),
    data: jsonb('data').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'string',
    }).notNull(),
    updatedAt: timestamp('updated_at', {
      withTimezone: true,
      mode: 'string',
    }).notNull(),
  },
  (t) => [pgPrimaryKey({ columns: [t.collection, t.orgId, t.id] })],
);
