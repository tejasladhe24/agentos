# 185 — Project link file + token

**Status:** todo  
**Epic:** [179](./179-epic-agencyos-console-platform.md)  
**Phase:** 3  
**Depends on:** **181**

## Goal

FDE links a git repo to a console **project** via a checked-in link file (public ids) and a **secret token** in env (not git).

## Scope

1. File convention e.g. `agencyos-project-link.json` (or `agentos-` until rename): `projectId`, `clientId`, `apiBase`, optional capability snapshot
2. CLI: `agentos link` (prompt/login → write file); document token env var
3. Validate link against console/project API
4. Cookbook: link → local dev

## Done when

- [ ] Link file + CLI + token docs
- [ ] Tests for parse/validate
- [ ] `bun run ci` green

## Verify

- Link against local console API; invalid token fails closed
