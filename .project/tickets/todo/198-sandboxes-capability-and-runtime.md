# 198 — Sandboxes capability & runtime (Cloudflare Sandbox + local Docker)

**Status:** todo  
**Epic:** [179](./179-epic-agencyos-console-platform.md)  
**Phase:** 4  
**Depends on:** **181** (capability profiles), **187** (gateway upstream registry), **188** (internal CF deploy service), ADR [009](../../docs/adr/009-sandboxes-capability-cloudflare-substrate.md)

## Goal

Add **Sandboxes** as a first-class optional project capability (`sandboxes`): isolated ephemeral Linux environments for running code, shell commands, background processes, and interactive terminals, backed by **Cloudflare Sandbox (`@cloudflare/sandbox@next`)** in cloud and **Docker** locally — invisible behind `/api/ext/sandboxes/*`.

## Scope

1. **Gateway & kit API (`/api/ext/sandboxes/*`)**
   - Substrate-agnostic HTTP API + typed kit client: create/get/sleep/destroy sandbox, `exec(argv, { cwd, env, timeout })` returning process handles (`output`, `logs`, `waitForExit`, `kill`), file read/write, exposed port URLs, and interactive terminal session attach.
   - Enforces capability gate: returns clear error if `sandboxes` is disabled on the project (**181**).
2. **Cloud substrate adapter (Cloudflare Sandbox)**
   - Internal adapter under `deploy/cloudflare/` (or internal sandbox service) using `@cloudflare/sandbox@next` + matching `cloudflare/sandbox:next` image.
   - Scopes sandbox IDs by `(clientId, projectId, environmentId, sandboxId)`.
   - Never injects live secrets into sandbox env; outbound external API calls use platform-controlled outbound handlers.
3. **Local substrate adapter (Docker)**
   - Compose-compatible local sandbox runner wired via upstream registry (**186**–**187**) so `agencyos dev --docker` supports sandboxes locally with zero cloud bill.
4. **Quotas, lifecycle, and metering**
   - Per-plan limits: max concurrent sandboxes, idle sleep timeout, max TTL, CPU/RAM tier.
   - Record active sandbox compute seconds into platform usage metering (**125**) and surface in console Analytics (**197**).
5. **Console UI**
   - Project → Sandboxes tab: active/sleeping sandboxes per env, process logs, one-click sleep/destroy, and quota usage.

## Out of scope

- Exposing Wrangler or Cloudflare Sandbox bindings to clients.
- Docker-in-Docker on PAYG tiers.

## Done when

- [ ] `/api/ext/sandboxes/*` works locally on Docker and in cloud on Cloudflare Sandbox (`@cloudflare/sandbox@next`)
- [ ] Zero `@cloudflare/*` imports in `@agentos/core` or extension code
- [ ] Capability gate blocks requests when `sandboxes` is disabled on a project
- [ ] Live secrets are never passed into sandbox env; quota + idle sleep enforced
- [ ] Console Sandboxes tab lists instances and supports destroy
- [ ] `bun run ci` green

## Verify

- Enable `sandboxes` on a project → run `exec(["python3", "-c", "print(2 + 2)"])` via `/api/ext/sandboxes/*` locally and in cloud → stdout returns `4`, usage is metered, and sandbox sleeps/destroys cleanly
