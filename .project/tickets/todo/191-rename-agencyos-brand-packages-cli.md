# 191 — Rename wave A–B: AgencyOS brand, packages, CLI

**Status:** todo  
**Epic:** [179](./179-epic-agencyos-console-platform.md)  
**Phase:** 6  
**Depends on:** **153** (versioning baseline), epic docs (**180**)

## Goal

Rebrand developer-facing identity from **AgentOS** / `agentos` / `@agentos/*` to **AgencyOS** / `agencyos` / `@agencyos/*` without yet breaking production env/headers.

## Scope

1. **Wave A** — docs, PRD, tickets, UI `appName` defaults, log copy
2. **Wave B** — npm scope, CLI bin `agencyos` (compat shim `agentos` optional), Python package name
3. Changelog + SemVer impact per **153** (likely major or coordinated minor with aliases)
4. Update skills / AGENTS.md names carefully (may keep skill folder aliases)

## Out of scope

- Env / headers / collections (**192**)

## Done when

- [ ] New clones use AgencyOS branding and `@agencyos/*` (or documented dual package)
- [ ] `bun run ci` green
- [ ] Version/changelog updated

## Verify

- `pnpm` workspace resolves; `agencyos help` works; docs say AgencyOS
