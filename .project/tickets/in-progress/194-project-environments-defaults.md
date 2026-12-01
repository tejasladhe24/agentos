# 194 — Project environments (development / release-candidate / production)

**Status:** in-progress (as-built notes below)  
**Epic:** [179](./179-epic-agencyos-console-platform.md)  
**Phase:** 1–4 (model with **181**; deploy targeting with **188**)  
**Depends on:** **181** (Project entity), ADR [008](../../docs/adr/008-client-project-tenant-capability.md)

## Goal

Every **project** gets first-class **environments**. On project create, provision **three by default**:

| Environment         | Role                                                                |
| ------------------- | ------------------------------------------------------------------- |
| `development`       | Day-to-day FDE / unstable; local Docker maps here by default        |
| `release-candidate` | Pre-prod validation (staging / RC); promote from development builds |
| `production`        | Live tenant traffic; stricter secrets, plan limits, change control  |

Clients may add more later; these three are the platform default.

## Scope

1. **Data model** — `Environment` under Project: `id`, `projectId`, `slug` (`development` \| `release-candidate` \| `production` \| custom), `url?`, `status`, secrets/refs, createdAt
2. **Defaults** — project create always inserts the three default envs (idempotent)
3. **APIs** — list/get environments; optional create custom env; cannot delete the three defaults (or soft-archive only with guardrails)
4. **Isolation** — env-scoped: config/secrets, deploy target, upstream registry tip, usage attribution where applicable. **As built:** each environment inherits the project's BYO database by default. An environment can set its own `databaseUrl` (for example, a separate production DB). The URL is encrypted in the platform vault and referenced by `databaseConnectionRef`. Rotating or clearing it removes the old vault entry. Deploy targets and upstream registry are not built yet (**186**–**188**).
5. **Link / CLI** — project link can select env (default `development`); `agencyos deploy --env release-candidate|production`
6. **Console UI** (stub OK if **182** exists) — Environments tab per project
7. **Docs** — update restructure plan + ADR 008 glossary row for Environment; contrast with local Docker

## Out of scope

- Per-branch preview deploys & static free branch domains (handled in **196**)
- Branch → env auto-rules beyond a simple documented convention (e.g. `main` → RC, tags → prod) — may land in **195**

## Done when

- [x] New project always has the three default environments
- [x] APIs + tests; defaults cannot be hard-deleted
- [ ] Link/deploy can target an env (blocked on **186**–**188**)
- [x] Docs/ADR updated
- [x] `bun run ci` green

## Verify

- Create project → list envs = development, release-candidate, production
- Deploy (or stub) to RC does not change production URL tip
