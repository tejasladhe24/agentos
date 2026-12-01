# PRD — AgentOS experiment → AgencyOS Cloud

## Problem

Forward Deployed Engineers need to ship product features as **isolated extensions** (UI + AI tools/skills + backend) without forking the host app or wiring registries by hand. Backends must be **production-shaped** (auth, RBAC, data access, AI) without every service opening the database.

Agencies also need a **Vercel-like cloud**: a platform console for clients/projects/deploys, tenant workspaces for end customers, local Docker for free development, and **Cloudflare as hidden substrate** (not a user-facing host). Product brand target: **AgencyOS**. Plan: [agencyos-platform-restructure.md](./agencyos-platform-restructure.md); ADRs [007](./adr/007-platform-console-cloudflare-substrate.md), [008](./adr/008-client-project-tenant-capability.md); epic **179**.

## Goals

1. **Convention discovery** — drop files under `extensions/<id>/`; Shell and gateway pick them up (Next.js App Router–like DX).
2. **Sandbox UI** — extension views run in iframes over Comlink; crashes don’t take down the Shell.
3. **Per-feature backends** — Bun file-based `api/routes` or Python `services/<id>`.
4. **Driving builtins** — auth (Better Auth + RBAC), db-store, cache-store, AI always on (locked core; optional capabilities later).
5. **Clear vocabulary** — extension vs service vs package; **client / project / tenant / capability** (ADR 008).
6. **Agent-ready** — custom skills so Cursor/Claude plan tickets against the real architecture.
7. **Platform console** — operators and client admins manage projects/plans/deploys without Cloudflare UI (ADR 007, epic **179**).

## Non-goals (v1)

- Next.js host adapter (later spike).
- Real multi-region deploy / full MCP wire protocol.
- Letting customer services hold `DATABASE_URL`.

## Success metrics (experiment)

- `agentos dev` (via Bun) brings up Shell + builtins + sample CRM (Bun) + invoice-bot (Python).
- FDE can add a new extension UI file and see it hot-register.
- Disable customer extension → UI and proxy gone; builtins remain.
- Agent planning a ticket cites concepts.md boundaries correctly (via AgentOS skills).

## Personas

- **FDE** — builds customer extensions/services.
- **Platform eng** — owns `@agentos/core` and builtins.
- **Coding agent** — implements tickets; must load architecture skill first.
