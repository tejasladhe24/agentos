# 180 — AgencyOS vision freeze (PRD / concepts / roadmap)

**Status:** in-progress  
**Epic:** [179](./179-epic-agencyos-console-platform.md)  
**Phase:** 0  
**ADRs:** [007](../../docs/adr/007-platform-console-cloudflare-substrate.md), [008](../../docs/adr/008-client-project-tenant-capability.md) (already authored — accept + wire through docs)

## Goal

Make the console / client / project / tenant / CF-substrate model the documented product intent so agents stop planning single-Shell-only work.

## Scope

1. Update [prd.md](../../docs/prd.md) — AgencyOS cloud goals; keep extension-framework goals; link ADRs + restructure plan
2. Update [concepts.md](../../docs/concepts.md) — glossary rows for client, project, tenant, capability, console vs workspace; point to ADR 008
3. Update [roadmap.md](../../docs/roadmap.md) — epic **179** phases; portfolio blocked note
4. Confirm [agencyos-platform-restructure.md](../../docs/agencyos-platform-restructure.md) ticket IDs match **179**–**193**
5. Architecture skill / AGENTS.md — one-line pointer to ADR 007/008 when planning platform work

## Out of scope

- Implementing client/project APIs (**181**)
- Rename (**191**–**192**)

## Done when

- [x] ADRs **007** / **008** authored and linked from restructure plan
- [x] PRD, concepts, roadmap updated and cross-linked (initial pass)
- [x] Portfolio tickets noted blocked on epic **179** (tickets README)
- [x] Architecture skill / AGENTS.md pointer to ADR 007/008
- [x] `bun run ci` green (docs-only OK) — run when opening the PR for this ticket

## Verify

- Agent reading concepts cites client ≠ tenant and console ≠ product Shell
