# 148 — Storage: remove SQLite defaults and use Postgres only

**Status:** in-progress

## Goal

Remove SQLite fallbacks and `~/.agentos/store/*.sqlite` defaults from `auth` and `db-store` so AgentOS runs on Postgres everywhere (local dev, CI, and production). Fail fast when `AGENT_OS_EXT_AUTH_DB` or `AGENT_OS_EXT_DB_STORE_DATABASE_URL` is missing or not a `postgres://` / `postgresql://` URL.

## Depends on

- **16** builtin db-store, **56** auth Postgres backend (both done).

## Scope

1. **Auth builtin (`packages/core/builtins/auth/`):**
   - `api/env.ts`: `AGENT_OS_EXT_AUTH_DB` is required and must be a `postgres://` / `postgresql://` URL.
   - `api/lib/create-auth.ts`: remove `bun:sqlite`, `defaultDatabasePath()`, `openSqlite()`, `AuthSqlite`, and the SQLite dialect branch. Require a valid Postgres URL (`databaseUrl` / `databasePath` alias if needed, or `databaseUrl` everywhere).
   - `api/lib/rbac-store.ts` & `api/lib/org-store.ts`: remove SQLite branches; `AuthDialect` is `'postgres'`, `AuthDb` is `{ dialect: 'postgres'; client: Pool }`.
2. **DB-store builtin (`packages/core/builtins/db-store/`):**
   - `api/env.ts`: `AGENT_OS_EXT_DB_STORE_DATABASE_URL` is required and must be a `postgres://` / `postgresql://` URL. Remove `AGENT_OS_EXT_DB_STORE_PATH`.
   - `api/lib/create-db.ts`, `api/lib/schema.ts`, `api/lib/collections.ts`: remove `bun:sqlite`, `drizzle-orm/bun-sqlite`, `sqliteDocuments`, `defaultSqlitePath()`, `ensureSqliteSchema()`, and SQLite branches. `Dialect` is `'postgres'`.
   - `api/server.ts`: pass only `databaseUrl`.
3. **Local dev & CI:**
   - Root `docker-compose.yml` running Postgres (`pgvector/pgvector:pg16`, user/pass/db `agentos`, port `5432`).
   - Root `.env.example` and `examples/client-app/.env.example` with local Postgres URLs (un-ignore `!.env.example` in `.gitignore`).
   - `.github/workflows/ci.yml`: add a `postgres` service container (`pgvector/pgvector:pg16`) and pass `AGENT_OS_TEST_DATABASE_URL`.
4. **Tests:**
   - Shared Postgres test database helper (`packages/core/builtins/db-store/tests/pg-test-db.ts`) that creates an isolated temp database per suite and drops it in `afterAll`.
   - Migrate all `auth`, `db-store`, `secrets/db-store-client`, and `env` tests off SQLite onto Postgres.
   - Remove `skipIf(!runPostgres)` from `create-auth-postgres.test.ts` so it always runs.
5. **Docs:**
   - Update `.project/docs/builtins.md`, `.project/docs/codebase-and-deployment.md`, and `deploy/README.md` to reflect Postgres-only storage and the local `docker compose up -d` workflow.

## Done when

- [x] No `bun:sqlite` or `drizzle-orm/bun-sqlite` imports remain in `packages/`
- [x] `auth` and `db-store` fail fast when DB URL env vars are missing or non-Postgres
- [x] `AGENT_OS_EXT_DB_STORE_PATH` is removed
- [x] Root `docker-compose.yml` and `.env.example` (plus `examples/client-app/.env.example`) provide local Postgres setup
- [x] `.github/workflows/ci.yml` runs tests against a Postgres service container
- [x] All auth, db-store, secrets, and env tests pass against Postgres
- [x] `bun run ci` passes

## Verify

- `docker compose up -d`
- `bun run ci`
- Start `examples/client-app` with Postgres env vars in `.env` → `auth` and `db-store` boot with `dialect=postgres`; starting without DB env vars fails fast.

## As built

- **DB-store (`packages/core/builtins/db-store/`):** removed `bun:sqlite`, `drizzle-orm/bun-sqlite`, `sqliteDocuments`, `AGENT_OS_EXT_DB_STORE_PATH`, and `~/.agentos/store/db-store.sqlite`. `AGENT_OS_EXT_DB_STORE_DATABASE_URL` is now a required `postgres://` / `postgresql://` URL in `env.ts` and `createDb()`. `Dialect` is `'postgres'`.
- **Auth (`packages/core/builtins/auth/`):** removed `bun:sqlite`, `AuthSqlite`, `defaultDatabasePath()`, and all SQLite branches across `create-auth.ts`, `rbac-store.ts`, and `org-store.ts`. `AGENT_OS_EXT_AUTH_DB` is now a required `postgres://` / `postgresql://` URL in `env.ts` and `createAuth()`. `AuthDialect` is `'postgres'`.
- **Local dev & CI:** added root `docker-compose.yml` (`pgvector/pgvector:pg16`, user/pass/db `agentos`, port `5432`), root `.env.example`, and `examples/client-app/.env.example` (un-ignored `!.env.example` in `.gitignore`). Added a matching `postgres` service container to `.github/workflows/ci.yml` with `AGENT_OS_TEST_DATABASE_URL`.
- **Tests:** added `packages/core/builtins/db-store/tests/pg-test-db.ts` (`createTestDatabase`) which provisions an isolated temporary Postgres database per test suite and drops it on teardown. Migrated `db-store-server.test.ts`, `secrets/tests/db-store-client.test.ts`, `auth-server.test.ts`, `permission-cache.test.ts`, `sso.test.ts`, `production.test.ts`, `create-auth-postgres.test.ts` (no longer skipped), and `env.test.ts`.
- **Docs:** updated `.project/docs/builtins.md`, `.project/docs/codebase-and-deployment.md`, and `deploy/README.md`.
