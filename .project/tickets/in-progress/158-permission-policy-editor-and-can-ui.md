# 158 — Permission policy editor and `<Can>` UI boundary

**Status:** in-progress  
**Epic:** [154](./154-epic-canonical-rbac-permission-groups.md)

## Goal

Replace free-text permission editing with a **catalog-driven policy editor**, and ship a reusable UI boundary so extensions show/hide controls from the same permission strings the API enforces.

## Depends on

- Ticket **156** (catalogs)
- Ticket **157** (permission groups APIs)
- Ticket **129** (TanStack Form + Zod) — done
- `@agentos/ui` Field / Checkbox / Select / Dialog primitives

## Scope

1. **Settings UI** (Auth › Organization or dedicated Permissions section):
   - List permission groups for the active org
   - Create/edit group: pick **resource** → multi-select **actions** from catalog (no free-text required; advanced paste optional)
   - Assign members (`org_member`s; optionally show `org_admin` as all-access)
   - Read-only catalog browser for operators
2. **Remove / demote** free-text role permission textarea as the primary path (legacy role_permissions editor may remain read-only or admin-only during transition).
3. **`<Can>` boundary** in `@agentos/core/client` (and/or shell helper):
   - `<Can permission="files.write">…</Can>`
   - optional `CanAny` / `CanAll`
   - uses `useHostAuth().can` / `host.auth.can`; fail closed while loading
4. **Examples** — wire at least one builtin surface (e.g. Files write actions, AI settings, Email compose) through `<Can>` instead of ad-hoc role checks where practical.
5. **Settings `adminOnly`** — document relationship: coarse chrome vs fine-grained `<Can>`; do not remove `adminOnly` in this ticket.

## Out of scope

- Exhaustive rewrite of every builtin UI (**159** covers API; residual UI can follow)
- Impersonation chrome (**160**)

## Done when

- [x] Admins can build a group from resource/action pickers and assign users
- [x] `<Can>` exported and tested
- [x] At least one real Settings/manager surface uses `<Can>`
- [x] Free-text is no longer the only way to grant product permissions
- [x] `bun run ci` green

## Verify

- Create group “Reviewers” with `files.read` + `audit.read`; assign user; UI hides write controls; API still authoritative
