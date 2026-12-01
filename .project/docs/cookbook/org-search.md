# Org full-text search

Use platform FTS for “find that document” across tenant db-store collections. Do **not** open Postgres from an extension or stand up Elastic in the product.

## Bun / TypeScript

```ts
import { search } from '@agentos/core/api/search';

const { items } = await search(
  {
    q: 'overdue invoice',
    collections: ['kb_chunks', 'crm_notes'],
    limit: 20,
  },
  { orgId }, // peer / service path; browser sessions use the cookie via gateway
);

for (const hit of items) {
  console.log(hit.collection, hit.id, hit.rank, hit.data);
}
```

Under `agentos dev`, calls go to `{gateway}/api/ext/db-store/search`.

## What is indexed

All **string** fields inside the document `data` JSON (including nested). Numbers/booleans/arrays-of-objects are not stringified into the vector. Update a doc → the generated `search_vector` refreshes automatically.

## vs other “search”

| Surface        | Use for                                      |
| -------------- | -------------------------------------------- |
| `api/search`   | Keyword / phrase over org documents          |
| `vector-store` | Embedding similarity / RAG                   |
| Shell Cmd+K    | Navigate extensions / skills (not your data) |
| Files UI box   | Filter current folder listing                |
