import { and, eq, inArray } from 'drizzle-orm';

import { MAX_BULK_INSERT } from './constants';
import { CollectionError } from './collection-error';
import type { DbStoreContext } from './create-db';
import { pgDocuments } from './schema';
import { applySort, parseSort, type SortClause } from './sort';
import { matchesWhere, parseWhere, type FieldClause } from './where';

export { CollectionError } from './collection-error';

export type DocumentRow = {
  id: string;
  data: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export type QueryInput = {
  where?: Record<string, unknown>;
  sort?: Record<string, 'asc' | 'desc'>;
  limit?: number;
  offset?: number;
};

export type InsertInput = {
  id?: string;
  data: Record<string, unknown>;
};

export type BulkInsertInput = {
  docs: InsertInput[];
};

export type UpdateInput = {
  id: string;
  data: Record<string, unknown>;
  merge?: boolean;
};

export type DeleteInput = {
  id?: string;
  ids?: string[];
};

function assertDataObject(
  data: unknown,
  label = 'data',
): Record<string, unknown> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new CollectionError(`${label} must be a JSON object`);
  }
  return data as Record<string, unknown>;
}

function nowIso(): string {
  return new Date().toISOString();
}

function newId(): string {
  return crypto.randomUUID();
}

/** Stamp authoritative orgId into document data; reject conflicting client values. */
function stampOrgData(
  data: Record<string, unknown>,
  orgId: string,
): Record<string, unknown> {
  if (
    'orgId' in data &&
    data.orgId !== undefined &&
    data.orgId !== null &&
    data.orgId !== orgId
  ) {
    throw new CollectionError('orgId mismatch', 403);
  }
  return { ...data, orgId };
}

function stripOrgIdPatch(
  patch: Record<string, unknown>,
  orgId: string,
): Record<string, unknown> {
  if (
    'orgId' in patch &&
    patch.orgId !== undefined &&
    patch.orgId !== null &&
    patch.orgId !== orgId
  ) {
    throw new CollectionError('orgId mismatch', 403);
  }
  const { orgId: _ignored, ...rest } = patch;
  return rest;
}

function applyQueryPipeline(
  items: DocumentRow[],
  where: FieldClause[] | undefined,
  sort: SortClause[] | undefined,
  limit: number | undefined,
  offset: number,
): DocumentRow[] {
  let result = items.filter((item) => matchesWhere(item.data, where));
  result = applySort(result, sort);
  if (offset > 0) result = result.slice(offset);
  if (limit !== undefined) result = result.slice(0, limit);
  return result;
}

function isUniqueViolation(error: unknown): boolean {
  if (error && typeof error === 'object' && 'code' in error) {
    if ((error as { code?: unknown }).code === '23505') return true;
  }
  if (error && typeof error === 'object' && 'cause' in error) {
    const cause = (error as { cause?: unknown }).cause;
    if (cause && typeof cause === 'object' && 'code' in cause) {
      if ((cause as { code?: unknown }).code === '23505') return true;
    }
  }
  const message = error instanceof Error ? error.message : String(error);
  return message.includes('unique') || message.includes('duplicate');
}

/**
 * Collection CRUD over the shared Postgres `documents` table (logical partitions by name).
 * All reads/writes are scoped to `orgId` (SQL column + RLS are authoritative).
 *
 * Query filters/sort run in-process over the org+collection partition. Postgres
 * expression / GIN indexes (see create-db + builtins docs) speed common path
 * lookups when the planner can use them on larger tables.
 */
export async function queryCollection(
  ctx: DbStoreContext,
  collection: string,
  input: QueryInput = {},
  orgId: string,
): Promise<{ items: DocumentRow[] }> {
  const where = parseWhere(input.where);
  const sort = parseSort(input.sort);
  const limit =
    typeof input.limit === 'number' && input.limit >= 0
      ? Math.floor(input.limit)
      : undefined;
  const offset =
    typeof input.offset === 'number' && input.offset >= 0
      ? Math.floor(input.offset)
      : 0;

  const rows = await ctx.db
    .select()
    .from(pgDocuments)
    .where(
      and(eq(pgDocuments.collection, collection), eq(pgDocuments.orgId, orgId)),
    );
  const items: DocumentRow[] = rows.map((row) => ({
    id: row.id,
    data: row.data,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }));

  return { items: applyQueryPipeline(items, where, sort, limit, offset) };
}

export async function insertDocument(
  ctx: DbStoreContext,
  collection: string,
  input: InsertInput,
  orgId: string,
): Promise<DocumentRow> {
  const data = stampOrgData(assertDataObject(input.data), orgId);
  const id =
    typeof input.id === 'string' && input.id.length > 0 ? input.id : newId();
  const ts = nowIso();

  try {
    await ctx.db.insert(pgDocuments).values({
      collection,
      orgId,
      id,
      data,
      createdAt: ts,
      updatedAt: ts,
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new CollectionError(`document already exists: ${id}`, 409);
    }
    throw error;
  }

  return { id, data, createdAt: ts, updatedAt: ts };
}

/**
 * Insert many documents in one all-or-nothing transaction.
 * Bounded by {@link MAX_BULK_INSERT}. Duplicate ids in the batch or vs existing rows → 409 + rollback.
 */
export async function insertDocumentsBulk(
  ctx: DbStoreContext,
  collection: string,
  input: BulkInsertInput,
  orgId: string,
): Promise<{ items: DocumentRow[] }> {
  if (!Array.isArray(input.docs)) {
    throw new CollectionError('docs must be an array');
  }
  if (input.docs.length === 0) {
    throw new CollectionError('docs must be a non-empty array');
  }
  if (input.docs.length > MAX_BULK_INSERT) {
    throw new CollectionError(
      `docs exceeds max bulk size of ${MAX_BULK_INSERT}`,
    );
  }

  const ts = nowIso();
  const seen = new Set<string>();
  const prepared: DocumentRow[] = [];

  for (const [i, doc] of input.docs.entries()) {
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
      throw new CollectionError(`docs[${i}] must be an object`);
    }
    const data = stampOrgData(
      assertDataObject(doc.data, `docs[${i}].data`),
      orgId,
    );
    const id =
      typeof doc.id === 'string' && doc.id.length > 0 ? doc.id : newId();
    if (seen.has(id)) {
      throw new CollectionError(`duplicate id in bulk batch: ${id}`, 409);
    }
    seen.add(id);
    prepared.push({ id, data, createdAt: ts, updatedAt: ts });
  }

  try {
    await ctx.db.transaction(async (tx) => {
      for (const row of prepared) {
        await tx.insert(pgDocuments).values({
          collection,
          orgId,
          id: row.id,
          data: row.data,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        });
      }
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new CollectionError('document already exists in bulk insert', 409);
    }
    throw error;
  }

  return { items: prepared };
}

export async function updateDocument(
  ctx: DbStoreContext,
  collection: string,
  input: UpdateInput,
  orgId: string,
): Promise<DocumentRow> {
  if (typeof input.id !== 'string' || input.id === '') {
    throw new CollectionError('id is required');
  }
  const patch = stripOrgIdPatch(assertDataObject(input.data), orgId);
  const merge = input.merge === true;
  const ts = nowIso();

  const existing = await ctx.db
    .select()
    .from(pgDocuments)
    .where(
      and(
        eq(pgDocuments.collection, collection),
        eq(pgDocuments.orgId, orgId),
        eq(pgDocuments.id, input.id),
      ),
    )
    .limit(1);
  if (existing.length === 0) {
    throw new CollectionError(`document not found: ${input.id}`, 404);
  }
  const prev = existing[0]!.data;
  const data = stampOrgData(merge ? { ...prev, ...patch } : patch, orgId);
  await ctx.db
    .update(pgDocuments)
    .set({ data, updatedAt: ts })
    .where(
      and(
        eq(pgDocuments.collection, collection),
        eq(pgDocuments.orgId, orgId),
        eq(pgDocuments.id, input.id),
      ),
    );
  return {
    id: input.id,
    data,
    createdAt: existing[0]!.createdAt,
    updatedAt: ts,
  };
}

export async function deleteDocuments(
  ctx: DbStoreContext,
  collection: string,
  input: DeleteInput,
  orgId: string,
): Promise<{ deleted: number }> {
  const ids =
    Array.isArray(input.ids) && input.ids.length > 0
      ? input.ids.filter((id) => typeof id === 'string' && id.length > 0)
      : typeof input.id === 'string' && input.id
        ? [input.id]
        : [];

  if (ids.length === 0) {
    throw new CollectionError('id or ids required');
  }

  const removed = await ctx.db
    .delete(pgDocuments)
    .where(
      and(
        eq(pgDocuments.collection, collection),
        eq(pgDocuments.orgId, orgId),
        inArray(pgDocuments.id, ids),
      ),
    )
    .returning({ id: pgDocuments.id });
  return { deleted: removed.length };
}
