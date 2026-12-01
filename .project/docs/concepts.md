# Concepts & boundaries

Short definitions so humans and agents never confuse **extension**, **service**, and **packages**.

## Glossary

| Term                        | What it is                                                                                                                                                               | Where it lives                                         | What it is _not_                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ | ------------------------------------------------------------------- |
| **App / consumer**          | Product that mounts the Shell and owns customer features                                                                                                                 | `examples/client-app/`                                 | Not `@agentos/core` itself                                          |
| **Shell**                   | Host UI: slots, iframes, Cmd+K, Extension Manager page, chat chrome                                                                                                      | `@agentos/core` `shell/`, via `mountShell()`           | Not an extension; no domain business logic                          |
| **Gateway**                 | HTTP edge: registry, `/api/ext/:id/*` proxy, agent entrypoints                                                                                                           | `@agentos/core/gateway` fetch handlers (host-agnostic) | Not domain CRUD                                                     |
| **Extension**               | Feature unit: optional UI + agent decls + optional TS API routes                                                                                                         | `extensions/<id>/` or `packages/core/builtins/<id>/`   | Not a service process                                               |
| **Builtin extension**       | Platform extension, always on, not toggleable                                                                                                                            | `packages/core/builtins/<id>/`                         | Not copied into customer `extensions/` to “enable auth”             |
| **Customer extension**      | Product feature (CRM, invoices, …), toggleable                                                                                                                           | `examples/.../extensions/<id>/`                        | Must not open DB/cache directly                                     |
| **API (TS / Bun)**          | File-based HTTP routes via `createApp` / `loadRoutes`, run with **Bun**                                                                                                  | `extensions/<id>/api` (`server.ts` + `routes/**`)      | Not React UI; not a service; not run with Node                      |
| **Service**                 | Standalone process **decoupled** from the AgentOS TS stack (any language: Python / Rust / Go / …) for independent or high-performance work (inference, media, crawls, …) | `services/<id>/`                                       | Not under `extensions/<id>/`; not required to use AgentOS SDKs      |
| **BFF**                     | Informal name for API _or_ service                                                                                                                                       | Prefer saying **API** or **service**                   | —                                                                   |
| **`@agentos/core`**         | Framework: Shell, CLI, builtins, kits                                                                                                                                    | `packages/core`                                        | Not the customer app                                                |
| **`@agentos/core/client`**  | SDK for extension **UI** (iframes)                                                                                                                                       | Import in `ui/*.tsx`                                   | Never in `api/routes` or services                                   |
| **`@agentos/ui`**           | Shared shadcn + Tailwind primitives (Button, Input, Select, …)                                                                                                           | `packages/ui`                                          | Not a place for domain business logic                               |
| **`@agentos/core/api/*`**   | SDK for TS **API** routes                                                                                                                                                | Import in `api/routes/**`                              | Never in iframe UI                                                  |
| **`@agentos/core/gateway`** | Portable `(Request) => Response \| null` HTTP edge                                                                                                                       | `agentos start` / any host                             | Not Vite- or Cloudflare-specific                                    |
| **`@agentos/core/vite`**    | Vite plugin + Connect adapter over gateway                                                                                                                               | `vite.config.ts`                                       | Not the production gateway core                                     |
| **`agentos` (Python)**      | Optional SDK for **Python** services                                                                                                                                     | `services/<id>/` (Python)                              | Not required for Rust/Go services; not a subpath of `@agentos/core` |
| **Agent folder**            | tools / skills / instructions declarations                                                                                                                               | `extensions/<id>/agent/`                               | Runtime is builtin `ai`                                             |
| **Tool**                    | Named HTTP-backed callable                                                                                                                                               | Declared in `agent/`, implemented on API/service       | Not an in-process Vite function                                     |
| **Client**                  | Billing / console account (agency or ISV on AgencyOS Cloud) — owns projects and tenants                                                                                  | Planned (epic **179** / ADR 008)                       | Not the same as a tenant **org**                                    |
| **Project**                 | Deployable unit (app + extensions + services + capability profile)                                                                                                       | Planned (epic **179**)                                 | Not a single shared `CONSUMER_PATH` forever                         |
| **Tenant**                  | Client’s end customer — data + members                                                                                                                                   | Today’s **org** (`organizations`, `org_id`)            | Not the AgencyOS Cloud billing client                               |
| **Capability**              | Optional platform module on a project (`files`, `ai`, `email`, …); locked core always on                                                                                 | Planned (ADR 008)                                      | Not a customer CRM extension                                        |
| **Environment**             | Per-project deploy/runtime slice; defaults **development**, **release-candidate**, **production**                                                                        | Planned (tickets **194**–**195**)                      | Not a tenant org; local Docker usually maps to development          |
| **Platform console**        | Control plane UI (clients, projects, plans, deploys) — Cloudflare hidden                                                                                                 | Planned (ADR 007)                                      | Not the product workspace Shell                                     |
| **Product workspace**       | Tenant-facing Shell (extensions, org settings)                                                                                                                           | Today’s consumer Shell                                 | Not where platform operators manage all orgs long-term              |

**Platform direction:** [agencyos-platform-restructure.md](./agencyos-platform-restructure.md), ADR [007](./adr/007-platform-console-cloudflare-substrate.md), ADR [008](./adr/008-client-project-tenant-capability.md). Brand target: **AgencyOS** (rename tickets **191**–**192**). Until epic **179** ships, runtime remains the single-Shell AgentOS model below.

## Mental model

```text
┌──────────────────────────── consumer app ────────────────────────────┐
│  mountShell()  ←── @agentos/core                                     │
│  vite.config   ←── @agentos/core/vite                                │
│                                                                      │
│  ui/dashboard.tsx          ←── APP Home surface (in-process)         │
│  ui/dashboard-sidebar.tsx  ←── APP Home sidebar (in-process)         │
│                                                                      │
│  extensions/<id>/          ←── EXTENSION                             │
│    ui/*.tsx                ←── @agentos/core/client + @agentos/ui    │
│    agent/*                 ←── declarations for builtin ai           │
│    api/routes/**           ←── @agentos/core/api/*  (Bun)            │
│    meta.json               ←── Bun api and/or linked service         │
│                                                                      │
│  services/<id>/            ←── SERVICE (Python / Rust / Go / …)      │
│    HTTP on loopback        ←── optional agentos.* (Python only)      │
└──────────────────────────────────────────────────────────────────────┘
         │  /api/ext/<id>/*
         ▼
┌──────────────────────────── @agentos/core + @agentos/ui ─────────────┐
│  Shell + Gateway + builtins + shadcn primitives                      │
└──────────────────────────────────────────────────────────────────────┘
```

## Rules of thumb

1. **UI SDK** → `@agentos/core/client` only. Never `@agentos/core/api` in `ui/`.
2. **UI primitives** → `@agentos/ui` (shadcn) for buttons, inputs, checkboxes, selects, dropdowns, etc. Avoid native HTML controls unless specifically required.
3. **TS routes** → `@agentos/core/api/*` only. No customer product DB URL / Redis — use `/api/store` (db-store may use `AGENT_OS_EXT_DB_STORE_DATABASE_URL` internally only).
4. **Services** → `services/<id>/`, linked from `meta.json` (`api.language: "python"` **or** dual `service` beside a Bun `api` — ticket 83). Language-agnostic (Python / Rust / Go / …); **not** coupled to `@agentos/core`. Python may use optional `agentos.*`; other languages are plain HTTP. Use for inference, media, crawls, and similar — not for ordinary Bun CRUD.
5. **Auth/RBAC** → builtin `auth` + `@agentos/core/api/auth` (no second stack; no `/api/rbac`). Public sign-in/up/reset are **Shell gate** routes (`/login`, `/register`, `/forgot-password`, `/reset-password`); Auth secondary Activity Bar is **account settings** (profile / **organization** / **permissions** / roles / security / sign-out), not app Settings. Session exposes **`orgId`** (active tenant), membership list, and **`isSystemAdmin`**. Fixed roles only: deployment-wide **`system_admin`** (`user_roles`) and per-org **`org_admin`** / **`org_member`** (legacy `operator`/`admin` → `system_admin`; `owner`/`admin` membership → `org_admin`; `member`/`viewer`/`reviewer`/`sales` → `org_member`). Portfolio product access belongs in **per-org permission groups** (tickets 157–158) — named rule sets assigned in Auth Settings from the permission catalog; `POST /permissions/check` = role defaults ∪ group grants. Extensions declare permission **resources + actions** in `meta.json` `permissions` (`<resource>.<action>`); gate UI with `<Can permission="…">` / `useCan` (fail closed). Settings `adminOnly` remains coarse chrome visibility — do not replace it with `<Can>`. Use `requireOrg()` when FDE routes need a tenant; `requireSystemAdmin()` (alias `requireOperator`) for platform operators. **User impersonation** (ticket 160): `system_admin` / `org_admin` may **View as** a concrete user (`POST /impersonation/start|stop`); session `user`/permissions become the target while `actor` retains the real admin — not the same as operator **enter-org** (org context without membership). **SSO** (OIDC/SAML) via Better Auth `@better-auth/sso` — email/password remains; IdP claims map to fixed roles; optional `roleMappingJson.permissionGroupIds` assigns groups on provision. Role admin APIs under `/api/ext/auth/roles`, `/permission-groups`, and `/orgs/members` (permission `auth.roles.manage`). **Public extension portals** (trust center / client links) are declared in `meta.json` `public` — Shell admits those SPA paths without login; Bun APIs use short-lived signed tokens (`@agentos/core/api/public-token`) bound to `orgId` with a limited **token claim** (default `external_viewer`), not an org membership role. See [extensions.md](./extensions.md#permission-catalogs-metajson-permissions) and [extensions.md](./extensions.md#public-unauthenticated-routes).
6. **Tenancy** → orgs live in builtin `auth` (`organizations` / `org_members` / `user_active_org` / `org_domains`). Configure via `agentos.config.ts` → `tenancy: { orgs: 'single'|'multi', orgSwitching?, orgAdminCan? }` (one saas model; `single` = company workspace). Deployment-wide **`system_admin`** (`user_roles`; formerly `operator`) and per-org **`org_admin`** / **`org_member`**. Custom-domain sign-up looks up a claimed domain → **request to join** raises a platform **HITL** approval (`metadata.kind = auth.org_join`) → org admin resolves in **Approvals** → auth adds/invites as **`org_member`**; generic mailboxes still get a personal default org. **db-store** stamps and filters every tenant document by `org_id` (row-per-tenant, not DB-per-tenant). Pass `orgId` via `dbStore.collection(name, { orgId })` or forward the auth cookie; platform collections (`agentos_gateway`, hitl/audit/notifications/events outbox+jobs) use sentinel `__platform__`.
7. **App config** → consumer-root `agentos.config.ts` via `@agentos/core/config` (`defineConfig`). Holds FDE settings including **auth** flags and **branding** (`appName`, `logoUrl`, `faviconUrl`, fonts). Consumer `public/` assets are served at `/_public/<path>` by the gateway — use those URLs (or `https://…`) in branding, never filesystem paths. Secrets stay in `src/env.ts` / `createEnv` (never in branding).
8. **SQL/cache/vectors** → `dbStore` / `cacheStore` / `vector-store` → builtins only (customers never hold `DATABASE_URL`).
9. **TS backend** that uses the AgentOS API kit stays in the extension (`api/`, Bun). **Decoupled / high-performance backends** are **services** under `services/` (any suitable language).
10. **Builtins** locked; **customer** extensions toggleable.
11. **pnpm** installs the monorepo; **Bun** runs all TS/JS. Never Node for extension APIs or services.
12. **Env** → each extension exports `keys = () => createEnv(...)`; the app calls `createEnv({ extends: [keys(), ...] })`. Naming: `AGENT_OS_GLOBAL_*` (platform), `AGENT_OS_EXT_<DOMAIN>_*` (extensions). Helpers live in `@agentos/core/api/env`.
13. **Bun API kit** → `@agentos/core/api` (`createApp`, `loadRoutes`) wires `extensions/<id>/api/server.ts` + `api/routes/**/index.ts` (`[param]` → `:param`). Built-in `GET /health` → `{ ok: true }`. Domain clients (`auth`, `store`, …) live under `@agentos/core/api/*`.

## Prefer these words

| Say                     | Avoid                                              |
| ----------------------- | -------------------------------------------------- |
| extension API / Bun API | “the Node BFF”                                     |
| service                 | “Python extension folder” / “only FastAPI allowed” |
| builtin `auth`          | “rbac package” as separate builtin                 |
| `agentos.config.ts`     | stuffing secrets into the Vite plugin              |
| `db-store`              | “give the CRM service a database URL”              |
| secrets vault / env     | raw tokens in db-store docs or `agentos.config.ts` |
| `@agentos/ui` Button    | raw `<button>` / ad-hoc button CSS                 |
