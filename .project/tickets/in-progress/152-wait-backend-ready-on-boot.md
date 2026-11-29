# 152 — Wait for backend health before session check (Cloudflare cold start)

**Status:** in-progress

## Goal

On Cloudflare, unused containers pause. The next visit can load the SPA (or a cached shell) while the gateway / builtins are still waking, so session and API calls hit **502 Bad Gateway**. During the existing **"Checking session…"** boot gate, poll health endpoints every **2 seconds** for up to **10** attempts; only then fetch the auth session. If health never comes back, fail with a clear unavailable UI instead of cascading API errors.

## Depends on

- **54** / **62** / **64** — production `GET /healthz`, Cloudflare container readiness
- **135** — TanStack `AppRouter` session guard (`beforeLoad` + pending "Checking session…")

## Scope

1. **`waitForBackendReady` helper** (`packages/core/src/shell/lib/…`):
   - Poll `GET /healthz` and `GET /api/ext/auth/health` every **2s**, max **10** attempts (immediate first try).
   - Succeed only when both return OK.
   - Throw a dedicated `BackendUnavailableError` after exhausting attempts.
   - Injectable `fetch` / `sleep` for unit tests.
2. **`AppRouter`**:
   - Run the wait inside the `_shell` session guard (and public auth session lookup) **before** `fetchSession`, so the existing pending **"Checking session…"** / **"Loading…"** screens cover cold start.
   - Cache success for the page lifetime so later navigations do not re-poll.
   - On failure: `errorComponent` with a short message and reload/retry (no Shell chrome, no raw 502 spam).
   - Injectable override for tests (default wait stays real; router tests pass a no-op).
3. **Tests** for the helper (ok / retry / exhaust) and router wiring (wait before session; failure surface).

## Out of scope

- Changing Cloudflare Worker readiness (`READY_ATTEMPTS` / inactivity timeout).
- Deep health of every builtin (files, AI, …) — gateway + auth are enough for boot/session.
- Public extension portals (no session gate today).

## Done when

- [x] Cold start: UI stays on "Checking session…" / "Loading…" while health is polled (2s × ≤10)
- [x] Session fetch runs only after health succeeds
- [x] After 10 failed attempts, user sees a backend-unavailable error UI (not silent redirect / Shell with 502s)
- [x] Unit tests cover success, retry-then-success, and exhaustion
- [x] `bun run ci` passes

## Verify

- `bun run ci`
- `bun test packages/core/src/shell/tests/wait-for-backend.test.ts packages/core/src/shell/tests/app-router.test.tsx`
- Optional live: hit staging after inactivity, confirm boot gate waits instead of immediate 502s on `/session`
