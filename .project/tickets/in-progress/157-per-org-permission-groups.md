# 157 — Per-org permission groups

**Status:** in-progress  
**Epic:** [154](./154-epic-canonical-rbac-permission-groups.md)

## Goal

Add **org-scoped permission groups**: named sets of permission rules (from the extension catalog) that `system_admin` or `org_admin` create and assign to users. Product/app access lives here — not in membership roles.

## Depends on

- Ticket **155** (fixed roles)
- Ticket **156** (permission catalogs)

## Scope

1. **Data model** (auth Postgres / existing auth db — not a separate rbac builtin; ADR 002):
   - `permission_groups` — `{ id, org_id, name, description?, created_by, … }`
   - `permission_group_rules` — `{ group_id, permission }` (or resource+action)
   - `permission_group_members` — `{ group_id, user_id }` (org-scoped; user must be org member)
2. **APIs** (permission-gated: `system_admin` or `org_admin` + `auth.roles.manage` / successor):
   - CRUD groups; set rules; list assignable catalog permissions
   - Assign/unassign users
   - List effective permissions for a user in the active org
3. **Resolution** — `/permissions/check` and session helpers compute:

   ```text
   effective = role_defaults(system_admin|org_admin|org_member)
             ∪ ∪ groups(user, org).permissions
   ```

   `system_admin` / `org_admin` keep broad defaults (`*` or admin grant set); groups primarily specialize `org_member`.

4. **Audit** — group create/update/delete and membership changes.
5. **SSO hook** — optional later mapping of IdP groups → permission group ids (document; implement if cheap).

## Out of scope

- Full policy editor UX polish (**158**)
- Impersonation (**160**)
- Replacing plan/feature toggles (**124**) — groups gate actions inside enabled extensions; plans gate whether the extension exists for the org

## Done when

- [x] Tables + APIs + resolution wired into `/permissions/check`
- [x] Assigning a group changes `allowed` for that user without changing membership role
- [x] Non-admins cannot mutate groups
- [x] Tests: two users same role different groups → different checks
- [x] Docs updated
- [x] `bun run ci` green

## Verify

- `org_member` without `files.write` group → `POST /permissions/check { permission: "files.write" }` → `allowed: false`
- After group assign → `allowed: true`
