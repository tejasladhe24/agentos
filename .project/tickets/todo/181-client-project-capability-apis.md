# 181 — Client + Project + capability profile APIs

**Status:** todo  
**Epic:** [179](./179-epic-agencyos-console-platform.md)  
**Phase:** 1  
**Depends on:** **180**, ADR [008](../../docs/adr/008-client-project-tenant-capability.md)

## Goal

Persist and expose **clients**, **projects**, and **capability profiles** without requiring the full console UI yet.

## Scope

1. Data model (db-store platform and/or auth DB — choose in implement; document in ticket as-built)
   - Client: id, name, planTier, createdAt
   - Project: id, clientId, name, capabilities[], link metadata, createdAt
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

- [ ] APIs + persistence + tests
- [ ] Docs: cookbook or builtins note for operators
- [ ] `bun run ci` green

## Verify

- Create client → create project with AI off → profile persists; cannot disable auth/db-store
