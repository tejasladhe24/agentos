# 154 — Epic: Canonical RBAC, permission groups, and impersonation

**Status:** todo  
**Type:** epic

## Goal

Replace the TrustDesk-shaped role catalog (`operator`, `org_admin`, `member`, `reviewer`, `sales`, `viewer`, …) with a **fixed three-role model** for system and orgs, move product/app access into **per-org permission groups**, and add **true user impersonation** for `system_admin` and (scoped) `org_admin`.

Portfolio apps (TrustDesk, CloseDesk, …) must **not** invent membership roles. They declare **resource actions** on extensions; admins compose those into permission groups and assign groups to `org_member`s.

## Why

Today roles mix three concerns:

| Kind                | Examples today                  | Target                                  |
| ------------------- | ------------------------------- | --------------------------------------- |
| System              | `operator`, `admin`             | `system_admin`                          |
| Org                 | `org_admin`, `member`, `viewer` | `org_admin`, `org_member`               |
| Portfolio / product | `reviewer`, `sales`             | permission groups                       |
| Public links        | `external_viewer`               | keep as **token claim**, not membership |

Permission strings (`files.read`, …) and `requirePermissions` / `auth.can` already exist, but:

- extensions do **not** declare a resource/action catalog in `meta.json`
- the roles UI is free-text permission strings
- there is no permission-group model
- there is no reusable UI `<Can>` boundary
- operator **enter org** ≠ impersonate a user

## Target model

1. **Fixed roles only**
   - `system_admin` — deployment-wide (you / platform operators)
   - `org_admin` — org admin
   - `org_member` — org member
2. **Extension permission catalogs** — each extension registers `resource` + `actions` so the policy editor can list them.
3. **Per-org permission groups** — named rule sets (resource × actions) created by `system_admin` or `org_admin`, assigned to users.
4. **Enforcement**
   - API: effective permissions = role defaults ∪ group grants → existing `/permissions/check` + `requirePermissions`
   - UI: `<Can permission="…">` (and Shell filters) on top of `host.auth.can`
5. **Impersonation**
   - `system_admin` → any `org_admin` or `org_member` (any org)
   - `org_admin` → only `org_member`s in **their** org
   - act **as** the target user (not merely switching active org); audit start/stop; actor + target on session

## Child tickets (do in order)

| #       | Ticket                        | Delivers                                              |
| ------- | ----------------------------- | ----------------------------------------------------- |
| **155** | Fixed system/org roles        | Collapse catalog; migrate seeds/memberships/session   |
| **156** | Extension permission catalogs | `meta.json` resource/actions + aggregated catalog API |
| **157** | Per-org permission groups     | Store, assign, resolve effective permissions          |
| **158** | Policy editor + `<Can>` UI    | Catalog-driven editor; UI boundary component          |
| **159** | API enforcement pass          | Wire groups into checks; cover sensitive routes       |
| **160** | User impersonation            | Act-as-user for `system_admin` + scoped `org_admin`   |

## Depends on

- Ticket **75** (role admin API) — done
- Ticket **121** (tenancy presets / operators) — in progress; roles work should land after or alongside its membership model
- Ticket **123** (per-org SSO) — in progress; role-mapping claims should map to fixed roles + optional group ids, not portfolio roles

## Affects (do not block; update assumptions)

- **124** plans/feature toggles — org gates use `org_admin` + groups, not `reviewer`/`sales`
- **125** usage/billing — system vs org capability checks
- **126** white-label — org admin settings
- **88–92**, **162**–**172** portfolio MVPs — product access via permission groups, not new membership roles
- **128** role-scoped Activity Bar — evolve toward permission/`<Can>` rather than portfolio role names

## Out of scope (epic)

- Plans / billing / white-label product work (124–126)
- Replacing Better Auth (ADR 002 still owns auth + RBAC)
- Nested impersonation or `org_admin` impersonating peer `org_admin`s

## Done when (epic)

- [ ] All child tickets **155–160** complete
- [ ] Only fixed roles remain for membership / system identity
- [ ] At least builtins (`files`, `auth`, `audit`, `secrets`, `notifications`/`email`, `ai`) declare catalogs
- [ ] Org admins can create a group from catalog actions and assign it to an `org_member`
- [ ] Denied API → 403; denied UI → hidden via `<Can>`
- [ ] `system_admin` can impersonate any org admin/member; `org_admin` can impersonate same-org `org_member`s only; audited
- [ ] Docs + concepts updated; `bun run ci` green on each child

## Verify

- Two `org_member`s in the same org with different groups see different Files/AI actions
- Free-text portfolio roles (`reviewer`, `sales`) no longer appear in membership pickers
- Impersonation banner shows target identity; stopping returns to the actor
