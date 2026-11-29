# 155 — Fixed system and org roles

**Status:** in-progress  
**Epic:** [154](./154-epic-canonical-rbac-permission-groups.md)

## Goal

Collapse the platform role catalog to three fixed roles — **`system_admin`**, **`org_admin`**, **`org_member`** — and migrate seeds, memberships, session shape, and Settings membership UI off portfolio roles (`reviewer`, `sales`, `viewer`, legacy `admin`/`owner`/`operator`/`member`).

## Depends on

- Epic **154**
- Ticket **121** (tenancy membership model) — prefer landing after or coordinated with its current `org_admin`/`member` semantics

## Scope

1. **Canonical roles**
   - `system_admin` — deployment-wide (`user_roles`); replaces `operator` (+ legacy global `admin`)
   - `org_admin` — org membership; keeps today’s `org_admin` name; folds legacy `owner`/`admin` membership into it
   - `org_member` — org membership; replaces `member` / `viewer` / `reviewer` / `sales` as membership roles
2. **Public tokens** — keep limited public-link claims (today `external_viewer`) as **token purpose/role claims**, not org membership roles; document the boundary.
3. **Migration** — map existing `org_members.role` and `user_roles` rows; seed `role_permissions` defaults for the three roles only (`system_admin`/`org_admin` → `*`; `org_member` → baseline read/session grants).
4. **Session** — expose `isSystemAdmin` (or equivalent); keep `orgId` + membership role; stop advertising portfolio roles in pickers.
5. **UI** — Organization › Members role dropdown: only `org_admin` | `org_member` (plus system-admin indicators where appropriate).
6. **SSO role mapping (123)** — document that IdP claims map to fixed roles (and later group ids in **157**), not `reviewer`/`sales`.

## Out of scope

- Permission groups (**157**)
- Extension catalogs (**156**)
- Impersonation (**160**)

## Done when

- [x] `PLATFORM_ROLES` / membership catalogs reduced to the three fixed roles (+ documented public-token claim)
- [x] Seeds and demo users migrated
- [x] Members UI no longer offers `reviewer` / `sales` / `viewer` / `member` as membership roles (use `org_member`)
- [x] Tests for session resolution and forbidden legacy role assignment
- [x] Docs (`concepts.md`, `builtins.md`) updated
- [x] `bun run ci` green

## Verify

- Invite/assign only `org_admin` or `org_member` in an org
- Existing operator account behaves as `system_admin`
