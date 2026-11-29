# ADR 003 — Services live under `services/` (decoupled from the AgentOS stack)

## Status

Accepted (amended: services are **not** Python-only)

## Context

Extensions include TSX/TS and optional Bun APIs that use `@agentos/core/api/*`. Heavy or specialized work — AI inference, media encode/edit, crawlers, numerical pipelines — does not belong inside that stack. Colocating a separate runtime (FastAPI, a Rust binary, a Go worker, …) next to React files also harms DX (tooling, packaging, reviews).

Early drafts of this ADR named only Python. The durable decision is the **process boundary**, not the language.

## Decision

- **TypeScript backends** that use the AgentOS API kit stay in `extensions/<id>/api/` and run with **Bun**.
- **Services** live in `services/<id>/` and are linked from `extensions/<id>/meta.json`. They are **standalone processes**: not expected to import `@agentos/core`, not required to use the AgentOS SDK, and free to choose the best runtime for the job (**Python**, **Rust**, **Go**, and similar).
- Typical service workloads: model inference, media generation/editing, long crawls, and other high-performance or isolated tasks.
- Services speak **HTTP** (and optional worker semantics) to the gateway at a loopback port. They may call builtins over HTTP with a service token / org context; they must **not** hold customer `DATABASE_URL` / Redis credentials.
- **Python** remains the **first-class, CLI-supervised** path today (`api.language: "python"` or dual `meta.service`, uv/uvicorn, optional `agentos` SDK in `packages/python`). Other languages follow the same folder + port contract; process supervision beyond Python may be a custom command or an externally managed sidecar until the CLI grows explicit support.
- An extension may link a service **and** keep a Bun `api/` (ticket 83): `meta.service` beside `api.language: "bun"`. The gateway exposes the service under a documented mount (default `/_service`).

## Consequences

- Docs and skills teach **extension vs service** as a coupling/runtime boundary, not “TS vs Python”.
- `agentos dev` / `start` start Bun APIs and **Python** services automatically; Rust/Go (etc.) services must honor the same health/port contract when linked.
- Prefer saying **service** over “Python extension folder” or “the Node BFF”.
- Filename retained (`003-python-services-outside-extensions.md`) for stable links; treat the title/decision above as canonical.
