# 188 — Internal Cloudflare deploy service + console Deploy UI

**Status:** todo  
**Epic:** [179](./179-epic-agencyos-console-platform.md)  
**Phase:** 4  
**Depends on:** **182**, **187**, ADR [007](../../docs/adr/007-platform-console-cloudflare-substrate.md)

## Goal

Clients deploy projects from the **console** (or `agentos deploy`). Platform calls Cloudflare APIs with **our** credentials. No Wrangler/CF dashboard for clients.

## Scope

1. Internal deploy service: build project image, provision CF Container / DNS / secrets injection
2. Console Deploy UI: status, logs, URL
3. Wire project gateway builtins via upstream registry → platform
4. Move user-facing CF docs to internal-only; reframe ticket **65** as ops smoke
5. Keep `deploy/cloudflare` as adapter implementation detail

## Out of scope

- Dedicated pools (**189**)
- Per-branch preview deploys & static branch domains (**196**)

## Done when

- [ ] Console deploy produces reachable project URL without CF UI
- [ ] Client docs have zero Wrangler steps
- [ ] `bun run ci` green

## Verify

- Deploy sample project; hit product Shell; `/api/ext/files` hits platform; no CF login required
