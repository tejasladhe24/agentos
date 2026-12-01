/**
 * @agentos/core/api/search — org full-text search over db-store (ticket 174).
 *
 * Talks only to builtin db-store `POST /search`. No customer DATABASE_URL.
 */

import { resolveDbStoreApiBase, DB_STORE_ORG_ID_HEADER } from './store';

export type SearchHit = {
  collection: string;
  id: string;
  data: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  rank: number;
};

export type SearchInput = {
  q: string;
  collections: string[];
  limit?: number;
  offset?: number;
};

export type SearchResult = {
  items: SearchHit[];
};

export type SearchCallInit = {
  orgId?: string;
  headers?: HeadersInit;
  /** Override db-store API base (tests / peers). */
  apiBase?: string;
  env?: Record<string, string | undefined>;
};

function searchHeaders(init?: SearchCallInit): Headers {
  const headers = new Headers(init?.headers);
  headers.set('content-type', 'application/json');
  if (init?.orgId) {
    headers.set(DB_STORE_ORG_ID_HEADER, init.orgId);
  }
  return headers;
}

/**
 * Ranked full-text search across tenant collections for the active org.
 */
export async function search(
  input: SearchInput,
  init?: SearchCallInit,
): Promise<SearchResult> {
  const base = (
    init?.apiBase ?? resolveDbStoreApiBase(init?.env ?? Bun.env)
  ).replace(/\/$/, '');
  const res = await fetch(`${base}/search`, {
    method: 'POST',
    headers: searchHeaders(init),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(
      `db-store search failed (${res.status}): ${detail || res.statusText}`,
    );
  }
  return (await res.json()) as SearchResult;
}
