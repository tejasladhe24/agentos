# 182 — Platform console app shell + IA

**Status:** todo  
**Epic:** [179](./179-epic-agencyos-console-platform.md)  
**Phase:** 2  
**Depends on:** **181**, ADR [007](../../docs/adr/007-platform-console-cloudflare-substrate.md)

## Goal

Ship a **console consumer** (separate from product `client-app`) for platform/client admins: navigation for Clients, Projects, Plans, Usage, Deploys (stubs OK).

## Scope

1. New app path (e.g. `apps/console` or `examples/platform-console`) mounting Shell or a console-specific chrome
2. Auth: `system_admin` full access; stub `client_admin` scoped to own client
3. IA placeholders for surfaces filled in **183** / **188**
4. Feature flag / routing so product app unchanged

## Out of scope

- Moving all operator settings (**183**)
- CF deploy UI (**188**)

## Done when

- [ ] Console boots locally; role gate works
- [ ] Docs: how to run console vs product app
- [ ] `bun run ci` green

## Verify

- Non-admin cannot open console admin routes; admin sees Clients/Projects nav
