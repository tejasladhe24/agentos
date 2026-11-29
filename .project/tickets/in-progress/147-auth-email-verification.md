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
   - Send through the notifications email provider (`createProviders` from the notifications builtin, env from `@agentos/core/builtins/notifications/env`). Do not call `POST /notify`: auth mail has no org or session to send under (the route used to send anonymously, which made it an unauthenticated relay; see item 8).
   - Default in `createAuth` (no sender injected) logs the message, matching the reset-password dev behavior.
4. **Verify and resend routes.** `GET /verify-email` forwards to Better Auth (`autoSignInAfterVerification: true`, so the browser is signed in after clicking the link). `POST /send-verification-email { email }` always returns `{ ok: true }` so it does not reveal which addresses exist.
5. **Existing accounts.** The `user.emailVerified` column defaults to false, so enabling the check would lock out every account created before this ticket. A one-time backfill marks existing users verified, tracked by a marker row in `agentos_auth_meta`.
6. **Demo seed users** (`admin@example.com`, `viewer@example.com`) are created through `signUpEmail`, so they must be marked verified or demo sign-in breaks.
7. **Client.**
   - `signInWithEmail` throws `EmailNotVerifiedError` on `EMAIL_NOT_VERIFIED`. The login page shows a notice with a resend button.
   - `signUpWithEmail` returns `verificationRequired`. The register page shows a "check your email" state with a resend button instead of navigating into the app.
8. **Follow-ups found while building (also done here).**
   - `POST /notify` for `email` and `sms` fell through to an unauthenticated send when there was neither a session nor an org header. It now fails closed (`401`/`403`); `in_app` is unchanged.
   - Reset-password only logged its link. It now mails through the same sender.
   - Seeding the demo users triggered a verification email for each on every boot. Seeding now suppresses it.
   - An expired, invalid, or already-used verification link redirected to `/` and left an anonymous visitor on a silent login form. It now redirects to `/login?verify=already|expired|invalid` and the login page explains it.

## Out of scope

- SSO users (the check applies only to credential sign-in).
- The `X-AgentOS-Org-Id` peer header. The gateway forwards it as-is because extension servers call builtins through the gateway with it, so a browser could send it too. This is the platform's peer-trust model (db-store, secrets, files use it the same way). Stripping it at the gateway is a separate platform ticket.

## Done when

- [x] Sign-up with email/password creates an unverified account, sends one verification email, and returns no session
- [x] Sign-in with an unverified account returns `403 EMAIL_NOT_VERIFIED`
- [x] Following the verification link marks the account verified and signs the browser in (live, through the gateway)
- [x] Resend returns `{ ok: true }` for known and unknown addresses; only known unverified accounts get mail
- [x] Existing accounts are verified once at upgrade (idempotent across restarts; checked on Postgres 16 and SQLite)
- [x] Demo seed users stay usable
- [x] Register and login pages show the verification states (live)
- [x] Email and SMS `POST /notify` without a session or org header is refused (`401`) and never reaches a provider
- [x] Forgot-password sends the reset link by email through the platform provider, and unknown addresses get no mail
- [x] Seeding demo users sends no verification email
- [x] An expired, invalid, or reused verification link lands on `/login` with an explanation
- [x] `bun run ci` passes

## Verify

- `bun run ci`
- `bun test packages/core/builtins/auth` (from repo root)
- Local `agentos dev`: register a new account → "Check your email" shows → the verification link is logged in the auth output → open it → signed in. Login before verifying shows the notice and resend works.

## As built

- **Server:** `create-auth.ts` sets `requireEmailVerification`, `emailVerification.sendOnSignUp`, and `autoSignInAfterVerification`. The link is built on the Shell origin (`email-verification.ts`). Demo seed users are marked verified. A one-time backfill (marker row `agentos_auth_meta.email_verification_backfill_v1`) grandfathers existing accounts.
- **Routes:** `handleSignUp` returns `{ verificationRequired, email }` with no cookie. `handleSignIn` returns `403 { code: "EMAIL_NOT_VERIFIED" }`. `GET /verify-email` passes Better Auth's response through. When it sets a session, it also assigns the default viewer role and accepts pending org invites (these used to run at sign-up). `POST /send-verification-email` always returns `{ ok: true }`.
- **Email delivery:** `server.ts` sends through the notifications email provider (`createProviders` + `@agentos/core/builtins/notifications/env`), not `POST /notify`, which needs an org context.
- **Client:** `signInWithEmail` throws `EmailNotVerifiedError`. `signUpWithEmail` returns a `SignUpResult`. The login page shows a notice with resend. The register page shows "Check your email". Both use the shared `ResendVerificationButton`.
- **Gateway fix (found during live QA):** `ext-api-proxy` used `fetch`'s default redirect mode. A builtin 3xx (the verify link's redirect to the Shell) was followed upstream, returning the Shell's HTML and dropping `Set-Cookie`. The proxy now passes upstream redirects through (`redirect: 'manual'`). This affects every builtin redirect, not only auth.
- **Tests:** `email-verification.test.ts` (flow, backfill, helpers); `auth-server.test.ts` and `create-auth-postgres.test.ts` now sign up through the verify link; `auth-api.test.ts` (client); `ext-api-proxy.test.ts` (redirect pass-through). The Postgres test ran against `postgres:16-alpine` locally (`AGENT_OS_EXT_AUTH_DB`); CI skips it.
- **Live QA (`agentos dev`, Chrome):** register → "Check your email"; login before verifying → notice + resend (resend mail logged); clicking the link → signed in and redirected to the app.

### Follow-ups resolved in this ticket

- **`POST /notify` relay:** `handleNotify` returns the org-resolution error for `email` / `sms` when there is no session and no peer org header, before anything is enqueued or sent. A body `orgId` is not an identity. Existing notification tests that sent anonymously now send the peer header; new tests cover the refusal and that `in_app` stays open.
- **Reset-password mail:** `create-auth.ts` now builds the default `sendResetPassword` on the shared `sendEmail` (`renderPasswordResetEmail`, `buildPasswordResetUrl`). The `sendResetPassword` option still overrides it. Better Auth logs send errors instead of returning them, so a provider failure does not reveal which accounts exist.
- **Seed mail:** a `seeding` flag in `createAuth` makes `sendVerificationEmail` a no-op while the demo users are created.
- **Used or expired link:** `handleVerifyEmail` rewrites a redirect that sets no session cookie to `<origin>/login?verify=already|expired|invalid` (`verifyWithoutSessionRedirect`). `LoginPage` reads it with `readVerifyParam` and shows a notice.

### Still open (not in this ticket)

- The `X-AgentOS-Org-Id` peer header is trusted wherever a request can reach a builtin, including from a browser through the gateway (see Out of scope).
