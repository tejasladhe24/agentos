# 190 — Capability kit packages + init sync

**Status:** todo  
**Epic:** [179](./179-epic-agencyos-console-platform.md)  
**Phase:** 5  
**Depends on:** **181**, ADR [008](../../docs/adr/008-client-project-tenant-capability.md)

## Goal

Optional capabilities ship as installable **kit packages**; `agentos init` / sync installs deps from the project capability profile. Runtimes stay on platform/Compose.

## Scope

1. Extract or alias kits (start: files, ai) under future `@agencyos/*` or keep `@agentos/*` until rename
2. Locked core remains required
3. CLI sync from link + capability profile → `pnpm add` + config write
4. Gateway/kit fail closed when capability disabled
5. Docs: client vs runtime package split

## Done when

- [ ] Sync installs only enabled kits
- [ ] Disabled capability calls error clearly
- [ ] `bun run ci` green

## Verify

- Project with AI off: no AI kit required; `/api/ext/ai` blocked or unused
