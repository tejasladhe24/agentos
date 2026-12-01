# 189 — Shared vs dedicated builtin pools by plan

**Status:** todo  
**Epic:** [179](./179-epic-agencyos-console-platform.md)  
**Phase:** 4  
**Depends on:** **188**, **181**, ADR [007](../../docs/adr/007-platform-console-cloudflare-substrate.md)

## Goal

Map client plan tiers to builtin hosting: **shared** fleet (PAYG/Pro) vs **dedicated** pools (Enterprise).

## Scope

1. Plan tier field → pool assignment in upstream registry
2. Provisioning path for dedicated auth/files/ai/db (or documented subset for MVP)
3. Console UI: show isolation mode (shared/dedicated)
4. Docs: cost/isolation tradeoff

## Done when

- [ ] Shared default; enterprise can be marked dedicated (even if manual provision v1)
- [ ] Registry routes accordingly
- [ ] `bun run ci` green

## Verify

- Two clients on shared hit same files base with different org isolation; dedicated client has distinct base URL
