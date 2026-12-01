# 174 — Org full-text search (db-store FTS)

**Status:** in-progress

## Goal

Give every product a **platform full-text search** over org-scoped db-store documents so KnowledgeOS / CrmOS / CollabOS / LearnOS / audit-style “find that thing” do not invent private FTS stacks. Vector-store stays similarity-only; this ticket is keyword / phrase search (hybrid fuse with vectors can follow later).

## Depends on

- Ticket **71** (tenancy) — done
- Ticket **76** (query operators / GIN) — done
- Ticket **79** (vector-store) — done (out of scope for MVP hybrid)

## Scope

1. **Postgres `tsvector`** on `documents` (generated from JSON string values) + GIN index, org + collection scoped.
2. **`POST /api/ext/db-store/search`** — `{ q, collections: string[], limit?, offset? }` → ranked hits `{ collection, id, data, rank, … }`. Tenant org only (session / `X-AgentOS-Org-Id`); platform collections rejected or skipped.
3. **Kit** — `@agentos/core/api/search` (or `dbStore.search`) for Bun FDEs.
4. **Docs** — builtins + short cookbook; clarify FTS ≠ vector RAG ≠ Shell Cmd+K.
5. **Tests** — insert docs, search hits, org isolation, empty/invalid `q`.

## Out of scope

- Elastic / Meilisearch in core
- Cmd+K org-search UI (optional follow-up)
- Automatic hybrid RRF with vector-store
- Product-specific schemas

## Done when

- [x] FTS index + search API + kit
- [x] Org isolation proven
- [x] Docs + `bun run ci`

## Verify

- Two orgs with similar docs → each only sees own hits
- Query matching a title/body string returns ranked results
