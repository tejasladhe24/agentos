import { afterEach, describe, expect, test } from 'bun:test';

import { search } from '@agentos/core/api/search';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('@agentos/core/api/search', () => {
  test('posts to db-store /search with org header', async () => {
    globalThis.fetch = (async (input, init) => {
      expect(String(input)).toBe('http://db.test/search');
      expect(init?.method).toBe('POST');
      const headers = new Headers(init?.headers);
      expect(headers.get('x-agentos-org-id')).toBe('org_1');
      expect(JSON.parse(String(init?.body))).toEqual({
        q: 'invoice',
        collections: ['kb'],
        limit: 10,
      });
      return Response.json({
        items: [
          {
            collection: 'kb',
            id: '1',
            data: { title: 'Invoice' },
            createdAt: 't',
            updatedAt: 't',
            rank: 0.1,
          },
        ],
      });
    }) as typeof fetch;

    const result = await search(
      { q: 'invoice', collections: ['kb'], limit: 10 },
      { apiBase: 'http://db.test', orgId: 'org_1' },
    );
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.id).toBe('1');
  });
});
