# 147 — Auth: email verification for email/password sign-up

**Status:** in-progress

## Goal

New email/password accounts must prove they own their address before they can sign in. Today `sign-up` signs the user in immediately, so anyone can register an address they do not control.

## Depends on

- **15** builtin auth, **55** auth production hardening, **56** Postgres backend (all done).

## Findings and scope

1. **Better Auth is not configured for verification.** `create-auth.ts` sets only `emailAndPassword.enabled` and `sendResetPassword`. `requireEmailVerification` and `emailVerification.sendVerificationEmail` are unset, so sign-up creates a session right away.
2. **Sign-up and sign-in routes.** `routes.ts` `handleSignUp` requires a session after sign-up. With verification on, it must return `{ verificationRequired: true, email }` and no cookie. `handleSignIn` must return `403 { code: "EMAIL_NOT_VERIFIED" }` for unverified accounts.
3. **Verification email.**
   - Better Auth's default link points at `baseURL` (the auth server's `127.0.0.1:6110`), which browsers cannot reach. Build the link from `appOrigin` as `${appOrigin}/api/ext/auth/verify-email?token=…&callbackURL=${appOrigin}/`.
   - Send through the notifications email provider (`createProviders` from the notifications builtin, env from `@agentos/core/builtins/notifications/env`). Do not call `POST /notify`: it sends email with no org and no session, which makes it an unauthenticated relay.
   - Default in `createAuth` (no sender injected) logs the message, matching the reset-password dev behavior.
4. **Verify and resend routes.** `GET /verify-email` forwards to Better Auth (`autoSignInAfterVerification: true`, so the browser is signed in after clicking the link). `POST /send-verification-email { email }` always returns `{ ok: true }` so it does not reveal which addresses exist.
5. **Existing accounts.** The `user.emailVerified` column defaults to false, so enabling the check would lock out every account created before this ticket. A one-time backfill marks existing users verified, tracked by a marker row in `agentos_auth_meta`.
6. **Demo seed users** (`admin@example.com`, `viewer@example.com`) are created through `signUpEmail`, so they must be marked verified or demo sign-in breaks.
7. **Client.**
   - `signInWithEmail` throws `EmailNotVerifiedError` on `EMAIL_NOT_VERIFIED`. The login page shows a notice with a resend button.
   - `signUpWithEmail` returns `verificationRequired`. The register page shows a "check your email" state with a resend button instead of navigating into the app.

## Out of scope

- Reset-password email delivery (still logs the link; a follow-up can reuse the new sender).
- SSO users (the check applies only to credential sign-in).
- Gating the notifications `POST /notify` route for unauthenticated callers (pre-existing; flagged in the PR).

## Done when

- [x] Sign-up with email/password creates an unverified account, sends one verification email, and returns no session
- [x] Sign-in with an unverified account returns `403 EMAIL_NOT_VERIFIED`
- [x] Following the verification link marks the account verified and signs the browser in (live, through the gateway)
- [x] Resend returns `{ ok: true }` for known and unknown addresses; only known unverified accounts get mail
- [x] Existing accounts are verified once at upgrade (idempotent across restarts; checked on Postgres 16 and SQLite)
- [x] Demo seed users stay usable
- [x] Register and login pages show the verification states (live)
- [x] `bun run ci` passes

## Verify

- `bun run ci`
- `bun test packages/core/builtins/auth` (from repo root)
- Local `agentos dev`: register a new account → "Check your email" shows → the verification link is logged in the auth output → open it → signed in. Login before verifying shows the notice and resend works.

## As built

- **Server:** `create-auth.ts` sets `requireEmailVerification`, `emailVerification.sendOnSignUp`, and `autoSignInAfterVerification`. The link is built on the Shell origin (`email-verification.ts`). Demo seed users are marked verified. A one-time backfill (marker row `agentos_auth_meta.email_verification_backfill_v1`) grandfathers existing accounts.
- **Routes:** `handleSignUp` returns `{ verificationRequired, email }` with no cookie. `handleSignIn` returns `403 { code: "EMAIL_NOT_VERIFIED" }`. `GET /verify-email` passes Better Auth's response through. When it sets a session, it also assigns the default viewer role and accepts pending org invites (these used to run at sign-up). `POST /send-verification-email` always returns `{ ok: true }`.
- **Email delivery:** `server.ts` sends through the notifications email provider (`createProviders` + `@agentos/core/builtins/notifications/env`), not `POST /notify`. That route sends email with no org and no session, so it is an unauthenticated relay. Flagged for a follow-up.
- **Client:** `signInWithEmail` throws `EmailNotVerifiedError`. `signUpWithEmail` returns a `SignUpResult`. The login page shows a notice with resend. The register page shows "Check your email". Both use the shared `ResendVerificationButton`.
- **Gateway fix (found during live QA):** `ext-api-proxy` used `fetch`'s default redirect mode. A builtin 3xx (the verify link's redirect to the Shell) was followed upstream, returning the Shell's HTML and dropping `Set-Cookie`. The proxy now passes upstream redirects through (`redirect: 'manual'`). This affects every builtin redirect, not only auth.
- **Tests:** `email-verification.test.ts` (flow, backfill, helpers); `auth-server.test.ts` and `create-auth-postgres.test.ts` now sign up through the verify link; `auth-api.test.ts` (client); `ext-api-proxy.test.ts` (redirect pass-through). The Postgres test ran against `postgres:16-alpine` locally (`AGENT_OS_EXT_AUTH_DB`); CI skips it.
- **Live QA (`agentos dev`, Chrome):** register → "Check your email"; login before verifying → notice + resend (resend mail logged); clicking the link → signed in and redirected to the app.

### Known follow-ups

- Reset-password mail still only logs the link; it can reuse the new sender.
- Demo seed sends verification mail on boot (logged only in dev; seeding is off in production).
- Clicking an already-used link redirects to `/` without a session, so the user lands on login without an error message.
- Notifications `POST /notify` accepts email without a session or org (pre-existing; see above).
