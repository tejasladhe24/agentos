# 186 — Compose generator from meta + capabilities

**Status:** todo  
**Epic:** [179](./179-epic-agencyos-console-platform.md)  
**Phase:** 3  
**Depends on:** **185**, **181**

## Goal

Generate a local Docker Compose graph from project **capabilities** + scanned `extensions/*/meta.json` + `services/`, so FDEs run a full stack without Cloudflare cost.

## Scope

1. Scanner for Bun API ports and service ports/health from meta
2. Emit compose for: Postgres (existing), locked-core builtins, enabled optional builtins, extension APIs, services
3. CLI: `agentos dev --docker` (or `agentos compose up`)
4. Skip UI-only extensions; dual Bun+service mounts preserved
5. Docs: local free vs cloud billed

## Out of scope

- Cloud deploy (**188**)
- Upstream remapping (**187**) can land in parallel but Compose must expose stable service names for it

## Done when

- [ ] Generated compose brings up sample consumer + files/auth
- [ ] Tests for scanner / emit
- [ ] `bun run ci` green

## Verify

- Fresh link → compose up → `/healthz` and `/api/ext/auth/session` reachable
