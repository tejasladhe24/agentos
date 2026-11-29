# 149 — Deployed email/SMS providers: forward env and fail closed without a provider

**Status:** in-progress

## Goal

Make outbound email (auth verification and reset mail, notifications `email`) and SMS actually send in deployed environments. Today the notifications provider env (`AGENT_OS_EXT_NOTIFICATIONS_EMAIL_*`, `AGENT_OS_EXT_NOTIFICATIONS_SMS_*`) is missing from the Cloudflare container forwarding list, so secrets set with `wrangler secret put` never reach the container and the platform falls back to the `log` sink. The `log` sink reports `sent` without delivering, so a deployed app with no provider silently locks out new users (verification is required at sign-up).

## Depends on

- **73** notifications email and SMS channels (done).
- **62** `deploy/cloudflare` Worker + Containers adapter (done).

## Scope

1. **Forward keys (`deploy/cloudflare/lib/forward-env.ts`):** add `AGENT_OS_EXT_NOTIFICATIONS_EMAIL_PROVIDER`, `_EMAIL_API_KEY`, `_EMAIL_FROM`, `_EMAIL_ACCOUNT_ID`, and `_SMS_PROVIDER`, `_SMS_ACCOUNT_SID`, `_SMS_AUTH_TOKEN`, `_SMS_FROM` to `CONTAINER_ENV_KEYS`. Mirror them in `deploy/cloudflare/env.d.ts` and `.dev.vars.example`.
2. **Fail closed in production (`notifications/api/lib/providers/create-providers.ts`):** when the process is production (`AGENT_OS_GLOBAL_NODE_ENV` or `NODE_ENV` is `production`) and the email or SMS provider is unset or `log`, the channel provider returns `{ ok: false, error }` with an operator-readable message (name the env keys to set) instead of logging and reporting success. Non-production behavior is unchanged (`log` default).
3. **Wire the flag:** notifications `api/server.ts` and auth `api/server.ts` pass `production` into `createProviders`.
4. **Docs:** `deploy/README.md` env checklist, `deploy/cloudflare/README.md` secrets, `.project/docs/builtins.md` notifications delivery env (remove the "log sinks are fine in staging" implication), `.project/docs/codebase-and-deployment.md`.

## Done when

- [x] Email and SMS provider keys reach the container via `collectContainerEnv` (test covers it)
- [x] In production with no email provider, `createProviders({ production: true }).email.send()` returns `ok: false` and the notify delivery is `failed` with that error
- [x] Non-production with no provider still logs and returns `ok: true`
- [x] Sign-up, resend, and forgot-password refuse with `503 EMAIL_DELIVERY_UNAVAILABLE` before creating an account when no real provider is configured (test covers it)
- [x] `deploy/README.md`, `deploy/cloudflare/README.md`, and `builtins.md` list the email/SMS keys and the production behavior
- [x] `bun run ci` passes

## Resolved: sign-up hid a failed send

Probed with a throwing sender: Better Auth runs the verification send as a background task, logs `Failed to run background task`, and sign-up still returns `200 { verificationRequired: true }`. Sign-in then returns `403 EMAIL_NOT_VERIFIED` forever, so the account is locked out with no recovery path.

Fix: refuse before anything is created. `createAuth({ emailConfigured })` comes from the server (`!isUnconfiguredProvider(authEmail)`). When false, sign-up, send-verification-email, and forgot-password return `503 EMAIL_DELIVERY_UNAVAILABLE` (see `routes.ts`). A `verificationEmailFailed` flag was rejected: the send result is not reachable from the sign-up response.

**Still open (not this ticket):** a configured provider that fails transiently (Resend outage) during sign-up still creates an unverified account whose mail never left. Track as a follow-up: send synchronously or delete the account on send failure.

## Verify

- `bun test deploy/cloudflare/lib/forward-env.test.ts`
- `bun test packages/core/builtins/notifications/tests`
- `bun test packages/core/builtins/auth/tests`
- `bun run ci`
- Local: `AGENT_OS_GLOBAL_NODE_ENV=production` with no email keys → notify email `failed` with the config error.

## As built

- **Forwarding (`deploy/cloudflare/lib/forward-env.ts`):** added `AGENT_OS_EXT_NOTIFICATIONS_EMAIL_{PROVIDER,API_KEY,FROM,ACCOUNT_ID}` and `_SMS_{PROVIDER,ACCOUNT_SID,AUTH_TOKEN,FROM}` to `CONTAINER_ENV_KEYS`. Mirrored in `deploy/cloudflare/env.d.ts` and `.dev.vars.example`. Test: `forward-env.test.ts`.
- **Production guard (`notifications/api/lib/providers/create-providers.ts`):** `createProviders({ production })`. When production and the email or SMS provider is unset or `log`, the channel is `unconfigured:<channel>` and `send()` returns `ok: false` with the keys to set. `isProductionRuntime()` and `isUnconfiguredProvider()` are exported. Both servers pass `production: isProductionRuntime()`. Test: `notifications/tests/providers-production.test.ts`.
- **Auth 503 guard (`auth/api/lib/create-auth.ts`, `routes.ts`):** `emailConfigured` option (default `true`), exposed on `AuthContext`. Sign-up, send-verification-email, and forgot-password return `503 EMAIL_DELIVERY_UNAVAILABLE` before creating anything when it is false. Test: `email-verification.test.ts` (`email delivery not configured` block).
- **Docs:** `deploy/README.md` (new Email and SMS env table), `deploy/cloudflare/README.md` (secret commands), `.project/docs/builtins.md` (notifications and auth), `.project/docs/codebase-and-deployment.md`.
- **Staging caveat:** the staging Worker (`--env dev`) sets `NODE_ENV=development`, so the guard does not apply there. Its keys must be set with `wrangler secret put … --env dev`, or sign-up on staging will log instead of sending.
