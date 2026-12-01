/**
 * Platform stores over db-store platform collections (ADR 004), plus an
 * in-memory implementation for tests.
 */

import { dbStore, resolveDbStoreApiBase } from '@agentos/core/api/store';

import {
  CLIENTS_COLLECTION,
  PROJECT_CONNECTIONS_COLLECTION,
  PROJECT_ENVIRONMENTS_COLLECTION,
  PROJECTS_COLLECTION,
} from './constants';
import type {
  Client,
  Collection,
  ConnectionRecord,
  PlatformStore,
  Project,
  ProjectEnvironment,
  Where,
} from './types';
import { createConnectionVault, type ConnectionVault } from './vault';

type Doc = { id: string };

/** db-store list page size for control-plane collections. */
const DB_LIST_LIMIT = 500;

function matchesWhere<T extends Doc>(doc: T, where?: Where): boolean {
  if (!where) return true;
  const record = doc as unknown as Record<string, unknown>;
  return Object.entries(where).every(
    ([field, value]) => record[field] === value,
  );
}

export function createMemoryCollection<T extends Doc>(): Collection<T> {
  const rows = new Map<string, T>();
  return {
    async list(where) {
      return [...rows.values()]
        .filter((doc) => matchesWhere(doc, where))
        .map((doc) => structuredClone(doc));
    },
    async get(id) {
      const doc = rows.get(id);
      return doc ? structuredClone(doc) : undefined;
    },
    async insert(doc) {
      if (rows.has(doc.id)) throw new Error(`duplicate id: ${doc.id}`);
      rows.set(doc.id, structuredClone(doc));
    },
    async update(doc) {
      if (!rows.has(doc.id)) throw new Error(`not found: ${doc.id}`);
      rows.set(doc.id, structuredClone(doc));
    },
    async remove(id) {
      rows.delete(id);
    },
  };
}

/**
 * db-store-backed collection. Every document is stored with its `id` in the
 * data as well, so `where: { id }` lookups work the same as for plans.
 */
export function createDbCollection<T extends Doc>(
  name: string,
  apiBase: string,
): Collection<T> {
  const col = () => dbStore.collection(name, { apiBase });
  const fromRow = (row: { id: string; data?: Record<string, unknown> }): T =>
    ({ ...(row.data ?? {}), id: row.id }) as unknown as T;

  return {
    async list(where) {
      const result = await col().query({
        ...(where ? { where } : {}),
        limit: DB_LIST_LIMIT,
      });
      return result.items.map(fromRow);
    },
    async get(id) {
      const result = await col().query({ where: { id }, limit: 1 });
      const row = result.items[0];
      return row ? fromRow(row) : undefined;
    },
    async insert(doc) {
      await col().insert({
        id: doc.id,
        data: { ...doc } as Record<string, unknown>,
      });
    },
    async update(doc) {
      await col().update({
        id: doc.id,
        data: { ...doc } as Record<string, unknown>,
        merge: false,
      });
    },
    async remove(id) {
      await col().delete({ id });
    },
  };
}

export function createMemoryPlatformStore(): PlatformStore {
  return {
    clients: createMemoryCollection<Client>(),
    projects: createMemoryCollection<Project>(),
    environments: createMemoryCollection<ProjectEnvironment>(),
  };
}

export function createDbPlatformStore(
  env: Record<string, string | undefined> = Bun.env,
): PlatformStore {
  const apiBase = resolveDbStoreApiBase(env);
  return {
    clients: createDbCollection<Client>(CLIENTS_COLLECTION, apiBase),
    projects: createDbCollection<Project>(PROJECTS_COLLECTION, apiBase),
    environments: createDbCollection<ProjectEnvironment>(
      PROJECT_ENVIRONMENTS_COLLECTION,
      apiBase,
    ),
  };
}

export function createMemoryConnectionVault(key: Uint8Array): ConnectionVault {
  return createConnectionVault({
    key,
    collection: createMemoryCollection<ConnectionRecord>(),
  });
}

/** Pass `key: null` when AGENT_OS_PLATFORM_SECRETS_KEY is unset; writes then fail closed. */
export function createDbConnectionVault(
  key: Uint8Array | null,
  env: Record<string, string | undefined> = Bun.env,
): ConnectionVault {
  return createConnectionVault({
    key,
    collection: createDbCollection<ConnectionRecord>(
      PROJECT_CONNECTIONS_COLLECTION,
      resolveDbStoreApiBase(env),
    ),
  });
}
