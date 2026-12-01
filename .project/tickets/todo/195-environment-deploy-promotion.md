# 195 — Environment deploy targets + promotion (dev → RC → production)

**Status:** todo  
**Epic:** [179](./179-epic-agencyos-console-platform.md)  
**Phase:** 4  
**Depends on:** **194**, **188**, **187**

## Goal

Wire the Cloudflare deploy pipeline and upstream registry so each **environment** has its own deploy tip / URL, and clients can **promote** artifacts along:

`development` → `release-candidate` → `production`

(not ad-hoc overwrite of production from local).

## Scope

1. Deploy service accepts `environmentId` / slug; records deployment history per env
2. Upstream registry: per-env builtin/project bases (at least separate URLs and secret sets)
3. Console: Deploy to env; Promote RC → production (confirm step); show per-env status
4. Optional git conventions (document): e.g. pushes to default branch → RC; tagged release → production — implement only if low-cost
5. Plan metering: attribute platform usage to project **and** environment where feasible
6. Guardrails: production deploys require client_admin (or higher); optional approval hook later

## Out of scope

- Per-branch preview deployments & static branch domains (handled in **196**)
- Multi-region active-active

## Done when

- [ ] Three env URLs/tips after deploy path works
- [ ] Promote RC → production is explicit in console
- [ ] Docs: promotion flow
- [ ] `bun run ci` green

## Verify

- Ship to development and RC independently; promote RC build to production without rebuilding from unrelated local state
