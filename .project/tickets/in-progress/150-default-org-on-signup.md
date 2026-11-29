# 150 — Auth: put every new account in an organization (invite or default org)

**Status:** in-progress

## Goal

A new account must never end up without an organization. An org-less user has `orgId: null`, so every tenant route that uses `requireOrg()` returns `403` and the Shell has no tenant to show. Today sign-up only creates the user and assigns the global `viewer` role; org membership appears only if an admin already invited that exact email.

There are two ways to onboard, and both must end in an org:

1. **Invited.** An org admin invites an email. The invitee gets an email with a link, opens it, signs in or creates an account, and lands in that org. No default org is created for them.
2. **Self sign-up.** The user signs up with no invite. Create a default org and make them its `owner`:
   - **Generic mailbox provider** (`@gmail.com`, `@outlook.com`, …): `<First name>'s Org`, for example `Tejas's Org`.
   - **Custom domain** (`@example.com`): the company name taken from the domain, for example `Example`.

## Depends on

- **15** builtin auth, **71** tenancy (orgs, members, invites), **147** email verification (done / merged).

## Findings

1. **No org on sign-up.** `handleVerifyEmail` (and the dead no-verification branch of `handleSignUp`) assign the `viewer` role and call `acceptPendingInvitesForUser`. When no invite matches, nothing else happens.
2. **Invites send no email.** `POST /orgs/members/invite` stores an `org_invites` row and returns. The Members UI toasts "Invite sent", but nothing is sent. The invitee has no link to open. A pending invite is only matched by email at verify time.
3. **Accounts that already exist without an org.** Sign-ups made before this ticket have no membership. They need to be healed, not just new ones.
4. **Dead session cookies hid the new session (found in live QA).** When the verify click carried a validly signed cookie whose session row was gone (expired, revoked, or left over from another database), Better Auth cleared it (`session_token=; Max-Age=0`) before issuing the new one. `cookieHeaderFrom` joined every `Set-Cookie` pair, so the empty cookie won, `getSession` found nothing, and the new account got no role and no org (the browser was still signed in, so it looked fine). The helper now replays `Set-Cookie` in order like a browser.
5. **Out of scope on purpose.** SSO-provisioned users keep joining the demo org as `viewer` (`provisionUser` in `create-auth.ts`); per-org SSO assignment belongs to ticket **123**. Joining an existing org automatically because a colleague already registered the same company domain is also out of scope. It needs domain ownership proof and admin consent.

## Scope

1. **Org provisioning (`api/lib/default-org.ts`, new).**
   - `isGenericEmailDomain(domain)`: exact list of mailbox providers plus regional `yahoo.*`, `hotmail.*`, `outlook.*`.
   - `defaultOrgNameFor({ name, email })`: generic provider → `<First name>'s Org` (first word of the account name, or the email local part when the name is the local-part fallback; falls back to `My Org`). Custom domain → registrable label of the domain, title-cased (`example.com` → `Example`, `acme.co.uk` → `Acme`, `my-company.io` → `My Company`).
   - `provisionUserOrg(db, user)`: accept pending invites for the verified email; if the user still belongs to no org, create the default org with the `owner` role and make it active. Idempotent. Concurrent calls for one user share one run, so a double click cannot create two orgs.
2. **Call sites (`routes.ts`).**
   - `handleVerifyEmail` (first session of a new account) and the no-verification branch of `handleSignUp`: replace the bare `acceptPendingInvitesForUser` with `provisionUserOrg`.
   - `handleSignIn`: run `provisionUserOrg` before building the session payload. This heals accounts that already exist without an org, and processes an invite for a user who signs in instead of signing up.
3. **Invitation email.**
   - `AuthContext` exposes `sendEmail` and `appOrigin`.
   - `POST /orgs/members/invite` (pending-invite case) emails `<appOrigin>/register?invite=<inviteId>` through the same sender as verification mail. The response gains `emailSent` (`false` when delivery failed; the invite still exists and the admin is told).
   - `GET /invites/:id` (public) returns `{ email, orgName, role }` so the register and login pages can show who invited the user and prefill the address. The invite id is an unguessable UUID; accepting an invite is still decided by the verified email, never by the id.
4. **Shell (`/register?invite=<id>`).**
   - `fetchInvitePreview(id)` in `auth-api.ts`, `readInviteParam(search)` in `auth-routes.ts`, and a `useInvitePreview` hook.
   - Register page: shows "You've been invited to join `<Org>`", prefills the email and locks it so the account matches the invite. The Login link keeps `?invite=`.
   - Login page: same notice and prefill; the Sign up link keeps `?invite=`.
5. **Cookie helper (`api/lib/http.ts`).** `cookieHeaderFrom` replays `Set-Cookie` in order: a later cookie replaces an earlier one of the same name, and an empty or `Max-Age=0` cookie removes it (Findings 4).
6. **Members UI toast.** Says "Invite emailed to …" when `emailSent`, otherwise "Invite created, but the email could not be sent".

## Out of scope

- SSO provisioning (see Findings 4) and joining by company domain.
- An already-signed-in visitor opening an invite link meant for another address.
- Invitation expiry and resend.

## Done when

- [x] Sign-up with a generic address (`jane.doe@gmail.com`, name "Jane Doe") ends with one org named `Jane's Org`, role `owner`, set as active
- [x] Sign-up with a custom domain (`sam@example.com`) ends with one org named `Example`, role `owner`, set as active
- [x] Name rules: regional providers, `co.uk`-style domains, hyphenated labels, and a missing name are covered by unit tests
- [x] An invited email that signs up and verifies lands in the inviting org with the invited role, active, and has **no** extra default org
- [x] Signing in with an account that has no org creates the default org once; signing in again changes nothing
- [x] Inviting a new email sends an email containing `/register?invite=<id>`; the response reports `emailSent`
- [x] `GET /invites/:id` returns the invite preview, and `404` for an unknown id
- [x] Register and login pages show the invite notice and prefill the email (live)
- [x] A browser holding a dead session cookie still gets its org when it verifies (live and test)
- [x] `bun run ci` passes

## Verify

- `bun run ci`
- `bun test packages/core/builtins/auth` and `bun test packages/core/src/shell/tests` (Postgres from `docker compose up -d`)
- Local `agentos dev`: register `you@gmail.com` → verify link → Settings → Organization shows `<You>'s Org`. Register `you@yourcompany.com` → org named after the domain. As admin, invite a new address → the logged email has the link → open it → register page shows the invite and the locked email → verify → lands in the admin's org only.

## As built

- **`default-org.ts`:** `isGenericEmailDomain`, `defaultOrgNameFor`, `provisionUserOrg` (invites first, then default org as `owner`; concurrent calls for one user share one run).
- **`routes.ts`:** `handleVerifyEmail`, `handleSignUp` (no-verification branch), and `handleSignIn` call `provisionUserOrg`. `handleInviteOrgMember` emails the link and returns `emailSent`. New public `GET /invites/:id`.
- **`create-auth.ts`:** `AuthContext` now carries `sendEmail` and `appOrigin`.
- **Shell:** `fetchInvitePreview`, `readInviteParam`, `withInviteParam`, `useInvitePreview`. `RegisterPage` takes `search`, shows the invite notice, and locks the email. `LoginPage` shows the notice and prefills.
- **Tests:** `default-org.test.ts` (naming, cookie helper, sign-up/invite/sign-in flows on Postgres); `auth-server.test.ts` (remove-member test now switches into the demo org, since every account starts in its own org); `auth-api.test.ts` and `auth-routes.test.ts` (client helpers).
- **Live QA (`agentos dev` on a throwaway Postgres DB, Chrome):**
  - Invite link `/register?invite=<id>` showed "invited to join Demo Organization" with the email prefilled and read-only; after verify the account had only `Demo Organization` as `reviewer`.
  - Plain sign-up as `priya@acme-widgets.io` ended in `Acme Widgets` as `owner`, shown in Settings → Organization, with the admin-only Activity Bar items visible.

### Still open (not in this ticket)

- SSO users still join the demo org as `viewer` (ticket **123** owns per-org SSO assignment).
- An org-less account created before this ticket is healed on its **next sign-in**, not while it still holds a live session.
- Invites do not expire and cannot be resent; the invite link needs `allowSignUp` enabled.
