# 121 — Tenancy: operators, org admins, and domain join requests

**Status:** in-progress

## Goal

One **saas** tenancy model for every deployment. “Internal company tool” is the same model with `orgs: 'single'` — not a separate preset.

Custom-domain sign-up stops blindly creating a new org every time. If an org already owns that domain, the user **requests to join**; an org admin approves → the system issues a normal **invite** (default role **member**) → existing invite accept puts them in that org.

| Delivery use                        | Config                    | Behavior                                                                 |
| ----------------------------------- | ------------------------- | ------------------------------------------------------------------------ |
| Multi-tenant product                | `orgs: 'multi'` (default) | Many orgs; self-serve create; switch; domain join requests               |
| Single-company / internal workspace | `orgs: 'single'`          | One org; create/switch hidden; domain join still applies for staff email |

Operators (deployment-wide) and org admins (per org, with `orgAdminCan` delegation) remain the two authority levels.

## Depends on

- Ticket **71** / **75** (org tenancy, role admin API) — done
- Ticket **101** (extension-registered Settings) — done
- Ticket **103**–**114** (integrations and storage settings to gate) — done
- Ticket **150** (default org on sign-up + invite email) — substrate; wrap, do not fork

## Today

- Ticket **150**: sign-up with no invite → `provisionUserOrg` always creates a default org (`owner`). Custom domains only affect the **name** (`Acme` from `@acme.com`), not lookup of an existing org.
- Invites exist (`org_invites` + email + accept on verify/sign-in).
- Roles are still `owner` / `admin` / `viewer` (no `org_admin` / `operator`).
- No deployment-wide operator; no `tenancy` config; no domain↔org binding; no join-request flow.

## Scope

### 1. Config (no multi-preset enum)

`agentos.config.ts`:

```ts
tenancy: {
  // defaults = multi-tenant saas
  orgs: 'single' | 'multi', // default 'multi'
  orgSwitching?: boolean,   // default: true when multi, false when single
  orgAdminCan?: Array<'members' | 'integrations' | 'storage' | 'retention' | 'sso' | 'roles'>,
}
```

- New templates / client-app may set `orgs: 'single'` when shipping a dedicated internal app.
- Unset `tenancy` → multi saas-compatible behavior (current) + optional startup note.
- Validate: `orgs: 'single'` implies `orgSwitching: false`.

### 2. Operator role (deployment-wide)

- Global `operator` in `user_roles` (not `org_members`). Session: `isOperator`.
- `requireOperator()` in `@agentos/core/api/auth` and `require_operator()` in Python.
- Bootstrap: first user, or `AGENT_OS_EXT_AUTH_BOOTSTRAP_OPERATOR_EMAIL`. Last operator cannot be removed.
- Operators: list all orgs, create/rename/archive, **enter** any org without membership; enter/exit/actions audited.

### 3. Org roles + `orgAdminCan`

- Canonical org roles: `org_admin`, `member`, `viewer` (map legacy `owner`/`admin` → `org_admin`).
- Org-settings APIs: operator **or** (`org_admin` **and** capability ∈ `orgAdminCan`).
- Re-gate integrations, files mounts, retention, roles, members.

### 4. Domain ↔ org + request to join (replaces blind create)

Build on [`default-org.ts`](packages/core/builtins/auth/api/lib/default-org.ts) / `provisionUserOrg`:

1. **Domain binding** — org stores claimed email domain(s) (e.g. `acme.com`). First user who creates the default org for a non-generic domain claims that domain on the org. Operators / org admins can manage domains later (Settings).
2. **Lookup on sign-up / after verify** — if the email’s domain is non-generic and an org claims it:
   - Do **not** create a new org.
   - Return / show that org as a **join candidate**.
   - User submits **request to join**.
3. **Join request** — raise a platform **HITL** approval (`metadata.kind = auth.org_join`); org admins see it in Approvals (no separate join table/UI).
4. **Admin approve** — resolve in Approvals; auth watches `hitl.resolved` and adds the user (or creates a normal **`member`** invite). Reject closes the request.
5. **No matching org** — keep today’s create-default-org path; creator is `org_admin` and the domain is claimed.
6. **Generic mailbox providers** (`gmail.com`, …) — never domain-match; always create personal default org (or accept pending invites only), same as today.
7. **`orgs: 'single'`** — block additional org creation / switching in API + UI; join-request still used so `@company.com` staff land in the one org as members after approval.

### 5. Invites

- Keep ticket **150** invite machinery; add expiry (e.g. 7d).
- Inviter: operator or `org_admin` with `members` (including approve-join → auto-invite).

### 6. Settings visibility

- `meta.json` `settings[]`: `scope: 'personal' | 'org' | 'deployment'` + org `capability`.
- Operator org picker when `orgs: 'multi'`; hidden when `single`.

### 7. Migration + seed

- Fresh-only posture: no compatibility backfills (`owner` role aliases, org-name soft-claim, or legacy join-request table migration).
- Demo: `admin@example.com` = operator + org_admin; `viewer@example.com` = member.

## Out of scope

- Full DNS domain verification (TXT) — soft claim on first create is enough for v1; harden in a follow-up if needed.
- Per-org SSO (**123**), plans (**124**), usage (**125**), white-label (**126**).
- Auto-join without admin approval (always request → invite).

## Done when

- [x] `tenancy` config (`orgs` single|multi, `orgAdminCan`, switching); no `internal` / `customer-facing` presets
- [x] Operator role + bootstrap + audited enter
- [x] `org_admin` + `orgAdminCan` on org-settings APIs
- [x] Domain claim + lookup; join request → admin approve → invite (member) → accept
- [x] Blind create only when no domain org exists (or generic email)
- [x] `orgs: 'single'` hides create/switch
- [x] Settings `scope` + operator picker (multi only)
- [x] Tests: domain match request; approve→invite→join as member; first domain user creates+claims; gmail still personal org; single-org gates
- [x] Docs: `concepts.md`, `builtins.md`; templates set tenancy when needed
- [x] `bun run ci` green

## Verify

- First `@acme.com` sign-up → creates “Acme” as `org_admin`, domain claimed.
- Second `@acme.com` sign-up → sees Acme, requests join → admin approves → invite email → accepts → **member** of Acme (no second org).
- `@gmail.com` sign-up → personal default org (unchanged).
- `orgs: 'single'`: no create/switch UI; domain join still works into the one org.
