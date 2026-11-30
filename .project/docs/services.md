# Services

A **service** is a standalone backend process for work that should **not** be coupled to the AgentOS TypeScript stack. It lives under `services/<id>/`, not inside `extensions/<id>/`.

Services are the right home for **independent / high-performance** tasks — AI inference, media editing and generation, crawlers, numerical pipelines, and similar — in whatever language fits (**Python**, **Rust**, **Go**, …). They talk to the gateway over **HTTP** on a loopback port. They are not required to import AgentOS libraries.

## Why separate?

| Keep in the extension                          | Put in a service                                          |
| ---------------------------------------------- | --------------------------------------------------------- |
| UI (`ui/*.tsx`), agent decls, Bun `api/routes` | Heavy compute, native deps, long jobs, alternate runtimes |
| `@agentos/core/client` / `@agentos/core/api/*` | Optional HTTP clients to builtins; no SDK required        |

Mixing a FastAPI tree, a Rust binary, or a Go worker with React/`tsx` in one folder hurts packaging, IDE support, and reviews. The extension stays the product face; the service is its own deployable process.

## Language policy

| Language              | Status today                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Python**            | First-class: `api.language: "python"` or dual `meta.service`; `agentos dev`/`start` runs uv/uvicorn; optional `agentos` SDK                 |
| **Rust / Go / other** | Same `services/<id>/` + port/health contract; implement a plain HTTP server; may be started outside the CLI or via a future `command` field |
| **Node**              | Do **not** use Node for services or extension APIs (Bun for TS/JS)                                                                          |

Prefer builtins (`ai`, `files`, …) when they already cover the need. Reach for a service when isolation, native performance, or a non-TS ecosystem matters.

## Layout (Python — documented default)

```text
services/<id>/
  pyproject.toml
  app/
    main.py
    routes/...
```

Linked from:

```json
// extensions/<id>/meta.json — service as the extension's sole upstream
{
  "api": {
    "language": "python",
    "root": "../../services/<id>",
    "port": 6102
  }
}
```

Or, when the same extension also has a Bun `api/` (ticket **83**):

```json
{
  "api": {
    "language": "bun",
    "port": 6201,
    "routesDir": "api/routes"
  },
  "service": {
    "root": "../../services/<id>",
    "port": 6211,
    "health": "/health",
    "mount": "/_service"
  }
}
```

Dual mode proxies the service under `/api/ext/<id>/_service/*` (mount stripped). See [extensions.md](./extensions.md#metajson-bun-api--linked-service).

### Layout (Rust / Go — conceptual)

```text
services/<id>/
  Cargo.toml | go.mod | …
  # binary exposes GET /health and domain routes on meta port
```

Point `api.root` / `service.root` at that folder and keep `port` / `health` accurate. Until the CLI supervises non-Python commands, run the binary yourself in dev (or a process manager in prod) so the gateway proxy still works.

## HTTP vs worker

| `api.kind` / `service.kind` | Role                                                           | Supervisor                        |
| --------------------------- | -------------------------------------------------------------- | --------------------------------- |
| `http` (default)            | Request/response                                               | Logged as HTTP service            |
| `worker`                    | Long jobs (crawls, inference batches) with concurrency/timeout | Logged as **worker**; injects env |

Worker example (ChannelGuard-oriented, Python):

```json
{
  "api": {
    "language": "python",
    "kind": "worker",
    "root": "../../services/crawler",
    "port": 6601,
    "health": "/health",
    "concurrency": 1,
    "timeoutSeconds": 300
  }
}
```

`agentos dev` / `agentos start` still launch uvicorn (`app.main:app`) for Python so `/health` and job-trigger routes stay gateway-proxied (`/api/ext/<id>/*`). For workers they also set:

| Env                               | From meta            | Read by          |
| --------------------------------- | -------------------- | ---------------- |
| `AGENT_OS_WORKER_CONCURRENCY`     | `api.concurrency`    | `agentos.worker` |
| `AGENT_OS_WORKER_TIMEOUT_SECONDS` | `api.timeoutSeconds` | `agentos.worker` |

Wrap long jobs (Python SDK):

```python
from agentos import create_app, worker

app = create_app()

@app.post("/crawl")
async def crawl() -> dict[str, bool]:
    async def job() -> None:
        ...  # Playwright, etc.

    await worker.run_job(job)
    return {"ok": True}
```

Scheduler jobs (ticket **74**) can `POST` the trigger URL; until then, call the route manually or via host cron.

### Headless browser image

Do not put Chromium in the default root [`Dockerfile`](../../Dockerfile). For browser workers, use the fragment [`deploy/docker/Dockerfile.playwright.fragment`](../../deploy/docker/Dockerfile.playwright.fragment) (OS libs) plus `playwright install chromium` in the service image.

### Egress / proxy (MVP)

Optional standard proxy env (rotation / residential pools are **out of scope** for MVP):

| Env                          | Purpose                                                         |
| ---------------------------- | --------------------------------------------------------------- |
| `HTTP_PROXY` / `HTTPS_PROXY` | Outbound crawl traffic via a fixed proxy                        |
| `NO_PROXY`                   | Bypass list (gateway, builtins, localhost)                      |
| `PLAYWRIGHT_PROXY_SERVER`    | Playwright-specific proxy URL when not using process-wide proxy |

Document required allowlists with the site owner; do not scrape third-party retailers without permission (ChannelGuard MVP uses mock storefronts / sandboxes only).

## SDK (optional, Python)

Python services **may** use the **`agentos`** package (`packages/python`) for auth, store, AI, HITL, worker helpers — convenience only, not a requirement for the service concept:

- `agentos.auth` — session + RBAC Depends
- `agentos.store` — db/cache clients → builtins
- `agentos.ai`, `agentos.hitl`, …
- `agentos.worker` — concurrency + timeout for `kind: "worker"`

Never open SQL/Redis from a service; call builtins via HTTP (SDK or raw). Rust/Go services use the same builtin HTTP contracts.

## Process

Started by `agentos dev` (with Vite) and `agentos start` (production, no Vite): Bun APIs always; **Python** services via uvicorn/uv. Non-Python services: honor port/health when linked; supervise per your language toolchain until first-class CLI support exists.

See [ADR 003](./adr/003-python-services-outside-extensions.md).
