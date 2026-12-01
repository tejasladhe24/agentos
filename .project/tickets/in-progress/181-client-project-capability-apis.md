# 181 — Client + Project + capability profile APIs

**Status:** in-progress (as-built notes below)  
**Epic:** [179](./179-epic-agencyos-console-platform.md)  
**Phase:** 1  
**Depends on:** **180**, ADR [008](../../docs/adr/008-client-project-tenant-capability.md)

## Goal

Persist and expose **clients**, **projects**, and **capability profiles** without requiring the full console UI yet.

## Scope

1. Data model (db-store platform and/or auth DB — choose in implement; document in ticket as-built)
   - Client: id, name, planTier, createdAt
   - Project: id, clientId, name, capabilities[], link metadata, createdAt
   - **As built:** platform records live on db-store, in `agentos_clients`, `agentos_projects`, `agentos_project_environments`, and `agentos_project_connections` (allowlisted in `PLATFORM_COLLECTIONS`). Code lives in `packages/core/src/platform/` and the `platform` builtin (port 6124).
   - **BYO database (decided):** project create requires `databaseUrl`, a Postgres connection string the client supplies. It is encrypted with AES-256-GCM under `AGENT_OS_PLATFORM_SECRETS_KEY`. The API returns only `database: { configured, connectionRef, hostHint }`. Rotation is `PUT /projects/:id/database`. Non-Postgres URLs such as Turso are rejected. Without the key, creation fails closed with `503 vault_unavailable`.
   - **Files and storage** use a shared platform pool keyed by `clientId`. That is a separate ticket and is not in this PR.
   - Capability set: locked core implicit (`auth`, `db-store`, gateway/shell glue, minimum events/audit); optional flags default **on**: `files`, `storage`, `ai`, `email`, `sms`, `otel`, `workflows`, `sandboxes`
2. APIs (system_admin; later client_admin scoped): CRUD client/project; get/set capabilities
3. Migration path: existing deployments remain single-Shell; feature-flag or no-op when unused
4. Tests for defaults (all optional on) and locked-core rejection
5. Hook for **194**: project create should be ready to spawn default environments (implement in **194** if not inlined here)

## Out of scope

- Console UI (**182**)
- Full environment model (**194**) / promotion (**195**)
- Compose / deploy (**186**–**188**)

## Done when

- [x] APIs + persistence + tests
- [ ] Docs: cookbook or builtins note for operators (ADR 007/008 and the restructure doc are updated; the operator cookbook note is not written yet)
- [x] `bun run ci` green

## Verify

- Create client → create project with AI off → profile persists; cannot disable auth/db-store
