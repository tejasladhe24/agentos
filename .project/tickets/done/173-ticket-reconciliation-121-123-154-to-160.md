# 173 — Ticket reconciliation: promote 121, 123, 154–160 → done

**Status:** done

## Goal

Run the **ticket reconciliation** process for tenancy, per-org SSO, and the canonical RBAC epic: move in-progress tickets whose implementations are merged into `dev` from `in-progress/` → `done/`, and set `**Status:** done`.

## Depends on

- None (process chore). User-authorized reconciliation for the covered batch.
- Closeout for **123** Done-when (docs + two-org SSO test) lands in the same PR when needed.

## Candidates

Verified against git history on `dev` (+ SSO closeout in this PR).

| Ticket  | Title                                                  | Commit / PR                           |
| ------- | ------------------------------------------------------ | ------------------------------------- |
| **121** | Tenancy: operators, org admins, domain join            | `4570a1b` feat(121) (#147)            |
| **123** | Per-org SSO connections                                | `259f31d` feat(123) (#148) + closeout |
| **154** | Epic: Canonical RBAC, permission groups, impersonation | children **155–160**                  |
| **155** | Fixed system/org roles                                 | `b1629bb` feat(155) (#150)            |
| **156** | Extension permission catalogs                          | `8b9a323` feat(156) (#151)            |
| **157** | Per-org permission groups                              | `7c16f24` feat(157) (#152)            |
| **158** | Permission policy editor + `<Can>`                     | `56fcfc3` feat(158) (#153)            |
| **159** | Permission API enforcement pass                        | `6e16c9f` feat(159) (#154)            |
| **160** | User impersonation                                     | `ddac27c` feat(160) (#155)            |

Also delete duplicate `todo/155-fixed-system-org-roles.md` (shadowed the real ticket).

**Leave in `in-progress/`:** **150**, **152**, **161** (not in this batch / still open).

## Done when

- [x] Each covered ticket file is moved `in-progress/` → `done/`
- [x] Each moved file has `**Status:** done`
- [x] Epic **154** moved to `done/` with Done-when checked
- [x] Duplicate `todo/155` removed
- [x] [`.project/tickets/README.md`](../README.md) open-set note updated
- [x] No product code changes beyond SSO closeout docs/tests already in this batch — ticket-folder moves for reconcile
- [x] `bun run ci` green

## Covered in this reconciliation

**121**, **123**, **154**, **155**, **156**, **157**, **158**, **159**, **160**.
