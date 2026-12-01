import { describe, expect, test } from 'bun:test';

import { CollectionError } from '@agentos/core/builtins/db-store/api/lib/collection-error';
import { parseSearchInput } from '@agentos/core/builtins/db-store/api/lib/search';

describe('parseSearchInput', () => {
  test('requires q and collections', () => {
    expect(() => parseSearchInput({})).toThrow(CollectionError);
    expect(() => parseSearchInput({ q: '  ' })).toThrow(/q required/);
    expect(() => parseSearchInput({ q: 'x', collections: [] })).toThrow(
      /collections/,
    );
  });

  test('rejects platform collections', () => {
    expect(() =>
      parseSearchInput({
        q: 'hello',
        collections: ['audit_entries'],
      }),
    ).toThrow(/platform collection/);
  });

  test('parses defaults', () => {
    const input = parseSearchInput({
      q: '  invoice  ',
      collections: ['kb_docs', 'notes'],
    });
    expect(input).toEqual({
      q: 'invoice',
      collections: ['kb_docs', 'notes'],
      limit: 25,
      offset: 0,
    });
  });
});
