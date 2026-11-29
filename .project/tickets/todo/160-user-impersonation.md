# 160 — User impersonation (system admin + org admin)

**Status:** todo  
**Epic:** [154](./154-epic-canonical-rbac-permission-groups.md)

## Goal

Let authorized admins **impersonate** a concrete user: the session acts **as the target** — same org membership, same permission groups, same UI — not merely switching the actor’s active org (`enter_org`).

| Actor          | May impersonate                                                          |
| -------------- | ------------------------------------------------------------------------ |
| `system_admin` | Any `org_admin` or `org_member` in any org                               |
| `org_admin`    | Only `org_member`s who belong to **their** org (active / membership org) |

## Depends on

- Ticket **155** (fixed roles / `system_admin`, `org_admin`, `org_member`)
- Ticket **157** (effective permissions for the target)
- Ticket **121** operator enter-org (keep as separate “enter org without membership”; do not conflate)

## Scope

1. **Semantics**
   - Start: actor selects target user → session carries `actor` (real admin) + `user` (target)
   - All permission checks, org context, and UI resolve as the **target**
   - Stop: restore actor session; no nested impersonation
2. **Authorization rules**
   - `system_admin` → any non–`system_admin` user
   - `org_admin` → target must be `org_member` of an org where the actor is `org_admin`; cannot impersonate other `org_admin`s or `system_admin`s
   - `org_member` → never
3. **APIs**
   - `POST /api/ext/auth/impersonation/start` `{ userId }` (gated by rules above)
   - `POST /api/ext/auth/impersonation/stop`
   - Session payload includes `impersonating: true`, `actorUserId`, target user fields
4. **Audit** — `auth.impersonation.start` / `stop` with actor, target, orgId, actorRole
5. **UI**
   - `system_admin`: Deployment / cross-org user search + org members tables
   - `org_admin`: Organization › Members “View as” on `org_member` rows only
   - Persistent banner: “Viewing as {name}” + Stop
   - Block dangerous actor-only actions while impersonating (e.g. starting another impersonation, billing, promoting members)
6. **Security**
   - Default deny: cannot impersonate `system_admin`; `org_admin` cannot impersonate peer `org_admin`s
   - HttpOnly session update; CSRF same as other auth mutations
   - Short idle timeout optional / documented

## Out of scope

- “View as role” without a concrete user
- Replacing operator enter-org (org context without membership) — keep both; document the difference
- Impersonating users outside the actor’s org (except `system_admin`)

## Done when

- [ ] Start/stop APIs + session shape
- [ ] `system_admin` can impersonate any org admin/member; `org_admin` only same-org `org_member`s
- [ ] Cross-org / peer-admin / system-admin targets rejected for `org_admin`
- [ ] Permission checks and Shell UI match the target user
- [ ] Banner + stop control
- [ ] Audit entries written
- [ ] Tests: scope matrix; nested start rejected; stop restores actor
- [ ] Docs: impersonation vs enter-org; who can impersonate whom
- [ ] `bun run ci` green

## Verify

- As `system_admin`, impersonate an `org_member` with a limited group → UI/API match that user
- As `org_admin`, impersonate an `org_member` in the same org → success; attempt another org or peer `org_admin` → 403
- Stop → actor capabilities restored without re-login
