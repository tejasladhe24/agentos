# Cookbook — Add a Python service for an extension

Services are **language-agnostic** (Python / Rust / Go / …) and decoupled from the AgentOS TS stack — see [services.md](../services.md). This cookbook is the **Python** (CLI-supervised) path.

1. Keep UI/agent under `extensions/my-feature/` (TypeScript only).
2. Create `services/my-feature/` with FastAPI + `pyproject.toml`.
3. Optionally depend on the `agentos` Python package; use `agentos.auth` / `agentos.store` / etc.
4. Link from `extensions/my-feature/meta.json`:
   - **Python-only:** `"api.language": "python"`, `"root": "../../services/my-feature"`, `"port": …`.
   - **Bun + service (dual):** keep `"api.language": "bun"` and add a sibling `"service": { "root", "port", "mount": "/_service" }` — see [extensions.md](../extensions.md#metajson-bun-api--linked-service). (This cookbook covers the Python path; services may also be Rust/Go/etc. — [services.md](../services.md).)
5. `agentos dev` / `agentos start` boot uvicorn for each linked service and proxy:
   - Python-only → `/api/ext/<id>/*`
   - Dual → `/api/ext/<id>/_service/*` (Bun keeps the rest of `/api/ext/<id>/*`)

Do **not** put Python packages inside `extensions/my-feature/`.
