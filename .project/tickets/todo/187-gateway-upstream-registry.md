# 187 — Gateway upstream registry (local | platform)

**Status:** todo  
**Epic:** [179](./179-epic-agencyos-console-platform.md)  
**Phase:** 3  
**Depends on:** **186** (or land stubs first), ADR [007](../../docs/adr/007-platform-console-cloudflare-substrate.md)

## Goal

Gateway resolves `/api/ext/:id` upstreams from a **registry**: local Compose DNS vs platform builtin bases — kits keep the same paths.

## Scope

1. Upstream map config (env / link file / generated JSON)
2. Change `ext-api-proxy` (and start/spawn) to use registry instead of only `127.0.0.1` + in-process ports
3. Modes: `local` (all local), `cloud` (builtins → platform, extensions → project services)
4. Tests for routing dual Bun+service mounts

## Done when

- [ ] Local and cloud mode documented + tested
- [ ] `bun run ci` green

## Verify

- Cloud mode: mock platform files base receives proxied `/api/ext/files`; extension still local/project URL
