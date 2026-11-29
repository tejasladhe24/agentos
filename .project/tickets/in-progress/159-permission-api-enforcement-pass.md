# 159 — Permission API enforcement pass

**Status:** in-progress  
**Epic:** [154](./154-epic-canonical-rbac-permission-groups.md)

## Goal

Make **effective permissions** (fixed role defaults ∪ permission groups) the single gate for sensitive APIs: every builtin/customer route that mutates or exposes tenant data declares a catalog permission and uses `requirePermissions` (or the extension’s `checkPermission` helper).

## Depends on

- Ticket **157** (groups resolve in `/permissions/check`)
- Ticket **156** (catalog names match route checks)
- Existing `@agentos/core/api/auth` `requirePermissions` / `requireOrg`

## Scope

1. **Audit builtins** — files, secrets, audit, notifications/email, inbound-email, ai, auth admin, integrations: ensure mutating routes require write/manage permissions; reads require read.
2. **Align names** — route checks use catalog ids (`files.write`, `integrations.manage`, …); add aliases only if needed for one release.
3. **Gateway / createApp** — document the pattern; no silent “session-only” on privileged routes.
4. **Customer samples** — crm-helper / demo routes that already check permissions updated to catalog strings.
5. **Negative tests** — `org_member` without grant → 403; with group grant → 200; `org_admin` / `system_admin` still allowed by defaults.
6. **Cache** — permission-cache invalidation on group membership/rule changes (soft-fail cache already exists).

## Out of scope

- UI `<Can>` coverage gaps (follow-ups OK if API is correct)
- Plan/feature enablement 403 `feature_not_in_plan` (**124**) — orthogonal; both may apply

## Done when

- [x] Sensitive builtin routes covered and tested
- [x] `/permissions/check` reflects groups for the same strings routes use
- [x] Docs: FDE checklist “declare in meta + requirePermissions + `<Can>`”
- [x] `bun run ci` green

## Verify

- User with only `files.read` can GET blobs, cannot PUT/DELETE
- User with `integrations.manage` can open AI/Email provider settings APIs
