/**
 * Org-scoped full-text search over `documents.search_vector` (ticket 174).
 */

import { CollectionError } from './collection-error';
import { isPlatformCollection } from './constants';
import type { DbStoreContext } from './create-db';
import type { DocumentRow } from './collections';

export type SearchInput = {
  q: string;
  collections: string[];
  limit?: number;
  offset?: number;
};

export type SearchHit = DocumentRow & {
  collection: string;
  rank: number;
};

export type SearchResult = {
  items: SearchHit[];
};

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;
const MAX_COLLECTIONS = 32;

export function parseSearchInput(body: Record<string, unknown>): SearchInput {
  const q = typeof body.q === 'string' ? body.q.trim() : '';
  if (!q) {
    throw new CollectionError('q required', 400);
  }
  if (!Array.isArray(body.collections) || body.collections.length === 0) {
    throw new CollectionError('collections must be a non-empty array', 400);
  }
  const collections = body.collections.filter(
    (c): c is string => typeof c === 'string' && c.trim().length > 0,
  );
  if (collections.length === 0) {
    throw new CollectionError('collections must be a non-empty array', 400);
  }
  if (collections.length > MAX_COLLECTIONS) {
    throw new CollectionError(
      `collections exceeds max of ${MAX_COLLECTIONS}`,
      400,
    );
  }
  for (const name of collections) {
    if (isPlatformCollection(name)) {
      throw new CollectionError(
        `platform collection not searchable: ${name}`,
        400,
      );
    }
  }
  const limit =
    typeof body.limit === 'number' && body.limit >= 0
      ? Math.min(Math.floor(body.limit), MAX_LIMIT)
      : DEFAULT_LIMIT;
  const offset =
    typeof body.offset === 'number' && body.offset >= 0
      ? Math.floor(body.offset)
      : 0;
  return { q, collections, limit, offset };
}

/**
 * Ranked FTS across one or more tenant collections for a single org.
 * Uses `plainto_tsquery` so user input is safe (no raw tsquery operators).
 */
export async function searchDocuments(
  ctx: DbStoreContext,
  input: SearchInput,
  orgId: string,
): Promise<SearchResult> {
  const limit = input.limit ?? DEFAULT_LIMIT;
  const offset = input.offset ?? 0;

  // Use the postgres.js client so array + tsquery bind cleanly.
  const rows = await ctx.client<
    {
      collection: string;
      id: string;
      data: Record<string, unknown>;
      createdAt: string;
      updatedAt: string;
      rank: number;
    }[]
  >`
    SELECT
      collection,
      id,
      data,
      created_at AS "createdAt",
      updated_at AS "updatedAt",
      ts_rank(search_vector, plainto_tsquery('english', ${input.q})) AS rank
    FROM documents
    WHERE org_id = ${orgId}
      AND collection = ANY(${input.collections})
      AND search_vector @@ plainto_tsquery('english', ${input.q})
    ORDER BY rank DESC, updated_at DESC
    LIMIT ${limit}
    OFFSET ${offset}
  `;

  const items: SearchHit[] = rows.map((row) => ({
    collection: row.collection,
    id: row.id,
    data: row.data ?? {},
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    rank: typeof row.rank === 'number' ? row.rank : Number(row.rank) || 0,
  }));

  return { items };
}
