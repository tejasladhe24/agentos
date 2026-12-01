# ADR 009 — Sandboxes capability (Cloudflare Sandbox substrate + local Docker)

## Status

Accepted

## Context

AgencyOS projects (AI coding agents, data/code interpreters, browser/automation extensions, interactive dev workspaces) need **isolated ephemeral Linux sandboxes** to run untrusted or dynamic code, shell commands, background processes, and interactive terminals without compromising the project runtime or neighboring clients.

In line with [ADR 007](./007-platform-console-cloudflare-substrate.md) and [ADR 008](./008-client-project-tenant-capability.md):

- Sandboxes are an **optional project capability** (`sandboxes`), metered against the client plan.
- Infrastructure (Cloudflare Sandbox on Cloudflare Containers) must stay **invisible** to clients and decoupled from `@agentos/core`.
- Local FDE development must work **for free** on Docker Compose using the same `/api/ext/sandboxes/*` paths.

## Research summary (Cloudflare Sandbox)

Cloudflare Sandbox provides isolated Linux environments on Cloudflare Containers driven from Workers:

- **SDK line:** Cloudflare recommends new projects target `@cloudflare/sandbox@next` (1.0 preview) with matching `cloudflare/sandbox:next` container images (never mix stable and `@next` lines).
- **Execution model (`@next`):** `sandbox.exec(argv)` starts a process and returns a handle (`output()`, `logs()`, `waitForExit()`, `waitForPort()`, `waitForLog()`, `kill()`). No implicit shell; each launch takes explicit `argv`, `cwd`, and `env`. Interactive PTY uses `createTerminal` + `connect`.
- **Capabilities:** filesystem read/write, bucket mounts, backups, exposed ports/preview URLs (wildcard DNS on custom domain), code interpreter, and sleep/destroy lifecycle.
- **Durability caveat:** process and terminal IDs belong to the current container instance; durable jobs must persist their spec (`argv`, `cwd`, `env`, app state) outside the container.
- **Security invariant:** live credentials must **not** be placed in sandbox env vars (`setEnvVars` / launch `env`); credentials stay in the Worker/platform and external API calls go through outbound handlers/proxies.

## Decision

1. **First-class optional capability (`sandboxes`)**
   - Declared in the project capability profile (**181**); default on for new projects, disableable per project, and gated by client plan tier.
   - Exposed to extensions/services through stable gateway paths `/api/ext/sandboxes/*` and a typed kit client (no `@cloudflare/*` imports in `@agentos/core` or customer extensions).

2. **Cloud substrate: Cloudflare Sandbox (`@cloudflare/sandbox@next`)**
   - Internal platform adapter (under `deploy/cloudflare/` or internal sandbox service) provisions and routes sandboxes per `(clientId, projectId, environmentId, sandboxId)`.
   - Adapter enforces lockstep between `@cloudflare/sandbox@next` and matching container images (`cloudflare/sandbox:next*`).
   - Any exposed sandbox preview ports route over the platform wildcard domain via the edge Worker.

3. **Local substrate: Docker container runner**
   - `agencyos dev --docker` (**186**–**187**) runs a local sandbox daemon/container adapter behind the same `/api/ext/sandboxes/*` HTTP contract so FDEs develop and test sandbox workflows locally with zero cloud cost.

4. **Security & isolation invariants**
   - **Never inject live secrets** (platform keys, tenant vault secrets, DB URLs) into sandbox env vars. External API access from inside a sandbox must flow through platform-controlled outbound handlers or short-lived scoped tokens.
   - Enforce per-plan quotas: max concurrent sandboxes, CPU/memory profile, idle sleep timeout, and max TTL before automatic destroy.
   - Meter sandbox runtime (active seconds, compute tier, storage/backups) into the platform usage/billing pipeline (**125**).

## Consequences

- New ticket **198** implements the `sandboxes` capability runtime, `/api/ext/sandboxes/*` API contract, local Docker adapter, Cloudflare Sandbox adapter, and console Sandboxes tab (active instances, logs, kill/destroy, usage).
- Ticket **181** includes `sandboxes` in the optional capability list.
- Other cloud adapters (e.g. Firecracker/Fly/E2B/gVisor) remain possible later because the gateway contract is substrate-agnostic.

## Non-goals (near term)

- Exposing raw Cloudflare Sandbox SDK or Wrangler config to clients.
- Persistent VM-style long-lived pet servers (sandboxes are ephemeral with sleep/destroy + optional backup/restore).
- Docker-in-Docker enabled by default for PAYG tiers.
