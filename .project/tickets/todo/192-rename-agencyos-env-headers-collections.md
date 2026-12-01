# 192 — Rename wave C–E: env, headers, collections

**Status:** todo  
**Epic:** [179](./179-epic-agencyos-console-platform.md)  
**Phase:** 6  
**Depends on:** **191**, **153**

## Goal

Migrate runtime identifiers with a **dual-read** window: `AGENCY_OS_*` / `X-AgencyOS-*` / `agencyos_*` collections, then drop `AGENT_OS_*` / `X-AgentOS-*` / `agentos_*`.

## Scope

1. **Wave C** — env helpers dual-read; update `.env.example`, deploy secrets checklist
2. **Wave D** — HTTP headers dual-read (org, user, AI source, trace, inbound HMAC)
3. **Wave E** — platform collections rename + migration job
4. Internal CF Worker/DO binding rename checklist (ops)
5. Remove dual-read after one release

## Done when

- [ ] Dual-read shipped and documented
- [ ] Migration runbook for staging/prod
- [ ] Follow-up ticket or checkbox to remove dual-read
- [ ] `bun run ci` green

## Verify

- Old env alone still boots during window; new env alone boots; mixed OK
