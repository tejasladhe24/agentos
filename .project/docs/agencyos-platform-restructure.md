# AgencyOS platform restructure — audit & development plan

**Status:** planning (epic [179](../tickets/todo/179-epic-agencyos-console-platform.md) ticketed; children 180–195 tracked in `.project/tickets/`)  
**Date:** 2026-12-01  
**Supersedes (product framing):** single-Shell AgentOS experiment in [prd.md](./prd.md) for the **cloud product** track. The extension framework goals remain; the **delivery model** changes.

This document captures the Vercel-like console vision (Cloudflare as hidden substrate), a codebase audit of what exists today, vocabulary (client vs tenant), and a concrete multi-phase development plan including the **AgentOS → AgencyOS** rename.

---

## 1. Target product (locked decisions)

### 1.1 Analogy

| Vercel                             | AgencyOS                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------ |
| Vercel dashboard                   | **Platform console** (control plane)                                     |
| Team / project                     | **Client account** → **Project** (deployable app)                        |
| Production / preview deploys       | Project deployments (git push / `agencyos deploy`)                       |
| Integrations                       | **Extensions** (+ **services**)                                          |
| Blob / KV / AI / Postgres partners | **Platform builtins** (files, cache, db-store, AI, …)                    |
| AWS under the hood                 | **Cloudflare** (Containers, R2, Workers, DNS) — **never** shown to users |
| `vercel link` + local CLI          | `agencyos link` + local Docker full stack                                |

### 1.2 Vocabulary

| Term                  | Meaning                                                                         |
| --------------------- | ------------------------------------------------------------------------------- |
| **Platform operator** | Us (AgencyOS Cloud). Operates CF account(s), shared builtins, console.          |
| **Client**            | Company with a console account (your customer / agency). Billing + projects.    |
| **Tenant**            | Client’s end customer — maps to today’s **org** (data isolation, members).      |
| **Project**           | Deployable unit: consumer app + `extensions/` + `services/` linked to a client. |
| **Capability**        | Optional platform module (files, AI, email/SMS, otel, …) enabled on a project.  |
| **Locked core**       | Never optional: auth, db-store, gateway/shell glue, events/audit minimum.       |

Do **not** use “org” alone for billing accounts. Prefer **client** (billing) vs **tenant/org** (product tenancy).

### 1.3 Hosting topology

```text
AgencyOS Cloud (our Cloudflare — invisible)
├── Shared builtins fleet     ← Pro / PAYG (logical tenancy + plan limits)
├── Dedicated builtins        ← Enterprise clients (optional silo)
├── Platform console          ← system_admin + client admins (scoped)
└── Per-project app deploys   ← Shell + that project’s extensions/services
      └── Tenants (orgs) under the client
```

- **Default:** shared builtin deployments; separate **limits** and data keys per client/tenant.
- **Enterprise:** optional dedicated CF containers / DB / R2.
- **Local:** Docker Compose mirrors the graph (free); same `/api/ext/*` paths.
- **Deploy:** gateway remaps **builtin** upstreams → platform; **customer** Bun/Python/Rust → that project’s containers.

### 1.4 Proxy model (stable paths)

Browser and kits always use:

- `/api/ext/<builtin-id>/*` (files, auth, ai, …)
- `/api/ext/<extension-id>/*` and `/_service` mounts

| Environment  | Builtin upstream               | Extension / service upstream              |
| ------------ | ------------------------------ | ----------------------------------------- |
| Local Docker | Compose service DNS            | Scanned from `./extensions`, `./services` |
| Cloud        | Platform shared/dedicated URLs | Project’s provisioned containers          |

### 1.5 Packages vs runtimes

- **Kits/clients** (`@agencyos/files`, …): installed in the FDE repo for enabled capabilities.
- **Builtin runtimes:** run on platform (cloud) or in local Compose — **not** re-hosted inside every CRM package for production.
- Scaffold from console capability config → `pnpm add` required kits + generate config/compose.

### 1.6 Rename

Product and repo brand: **AgencyOS** / `agencyos` (agencies across domains; not “AI-only”).  
Technical rename is a **dedicated phase** with dual-read for env/headers/collections — not day one of console work.

---

## 2. Audit — what exists today

### 2.1 Verdict

AgentOS is a **single-deployment product Shell** with **org-level multi-tenancy** (shared Postgres, `org_id` RLS). It is **not** yet a Vercel-like platform with a separate control plane and per-project deploys.

| Area         | Today                                                                | Gap                                                              |
| ------------ | -------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Tenancy      | Orgs + `system_admin` / `org_admin` / `org_member`                   | No **client** (billing) above orgs; no **project** deploy entity |
| Plans        | Per-org limits + extension inclusion (124/125/177/178)               | Operator UI lives inside product Settings, not a console         |
| Builtins     | Locked; **in every image** as loopback children                      | Not a shared multi-tenant control-plane fleet                    |
| Enable-state | Deployment-wide toggles for **customer** extensions                  | No project capability profile at create                          |
| Gateway      | `/api/ext/:id/*` → `127.0.0.1:<port>`                                | No env-specific upstream map (local Docker vs platform)          |
| CLI          | `create \| dev \| build \| start`                                    | No `link`, `deploy`, compose-from-meta, project registry         |
| Local Docker | Postgres only (`docker-compose.yml`)                                 | No full-stack Compose (gateway + builtins + extensions)          |
| Cloudflare   | Thin adapter but **operator-visible** (Wrangler, Worker names, docs) | Must become invisible substrate driven by console                |
| Deploy       | One `CONSUMER_PATH` baked into one image                             | No per-project build/deploy/preview                              |
| Branding     | AgentOS / `@agentos/*` / `AGENT_OS_*` (~700+ files)                  | Full rename tax                                                  |

### 2.2 Strengths to reuse

- Org isolation + plans + meters (entitlement engine).
- Host-agnostic gateway handlers.
- Portable Dockerfile + `agentos start`.
- Extension/service conventions + dual Bun/Python proxy.
- Permission catalogs / groups / impersonation.
- Deploy adapters pattern (`deploy/<cloud>/` disposable).

### 2.3 Key paths

| Concern        | Path                                                   |
| -------------- | ------------------------------------------------------ |
| Concepts       | `.project/docs/concepts.md`                            |
| Tenancy config | `packages/core/src/config/lib/tenancy.ts`              |
| Orgs / roles   | `packages/core/builtins/auth/`                         |
| Plans          | `packages/core/src/plans/`, `builtins/plans/`          |
| Gateway proxy  | `packages/core/src/gateway/lib/ext-api-proxy.ts`       |
| Start / spawn  | `packages/core/src/cli/lib/start.ts`, `spawn-stack.ts` |
| Deploy         | `Dockerfile`, `deploy/README.md`, `deploy/cloudflare/` |
| CLI            | `packages/core/bin/agentos`, `packages/core/src/cli/`  |

### 2.4 Open tickets vs this vision

| Tickets            | Relation                                                                                     |
| ------------------ | -------------------------------------------------------------------------------------------- |
| **177, 178**       | Land metering/matrix; later move operator plan UI into console                               |
| **153**            | Versioning — do **before** rename                                                            |
| **126**            | White-label — defer until client vs tenant branding is defined                               |
| **65**             | CF smoke — keep **internal** ops, not user docs                                              |
| **88–92, 162–172** | Portfolio MVPs assume current Shell — **park or reframe** until console/project model exists |
| **115–120**        | BYOK/files follow-ups — continue; settings chrome may move later                             |

---

## 3. Architecture target

```text
┌──────────────────────── Platform console ────────────────────────┐
│  Clients · Projects · Capabilities · Plans · Deploys · Usage     │
│  system_admin (us) · client_admin (scoped)                       │
└───────────────────────────────┬──────────────────────────────────┘
                                │ provision / webhook / deploy API
┌───────────────────────────────▼──────────────────────────────────┐
│  Cloudflare (hidden): Containers, R2, DNS, Workers edge          │
│  Shared builtins ◄──► optional dedicated pools (enterprise)      │
└───────────────────────────────┬──────────────────────────────────┘
                                │
┌───────────────────────────────▼──────────────────────────────────┐
│  Project runtime: Shell + extensions + services                  │
│  Gateway: /api/ext/* → platform builtins OR project containers   │
│  Tenants (orgs) inside the client’s product                      │
└──────────────────────────────────────────────────────────────────┘

Local: agencyos dev --docker → same graph on Compose (no CF bill)
```

---

## 4. Phased development plan

Ticket numbers below are **proposed** (start after current open set; adjust at reconciliation). Each phase ends with docs + `bun run ci` + a deployment PR only when promoting.

### Phase 0 — Vision freeze (1–2 weeks)

**Goal:** Write the new model into the repo so agents and humans stop building the wrong Shell.

| Work                                 | Deliverable                                                              |
| ------------------------------------ | ------------------------------------------------------------------------ |
| Update PRD / roadmap / concepts      | Client, project, tenant, capability, console vs workspace                |
| ADR: platform console + CF substrate | Non-goals: user-facing Wrangler; builtins-in-every-hobby-image long-term |
| ADR: client vs org                   | Billing account entity vs tenant org                                     |
| Epic ticket                          | Link this doc; park portfolio MVP start until Phase 3+                   |
| Finish **177/178**                   | Merge plan matrix + AI spend; note UI may move to console later          |

**Exit:** Docs and ADR merged; portfolio tickets marked “blocked on AgencyOS platform epic.”

---

### Phase 1 — Domain model: Client · Project · Capability (2–4 weeks)

**Goal:** Data model and APIs without full UI rewrite.

| Work                          | Notes                                                                                                                                                                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Client** entity             | Billing account; owns projects; plan attachment moves from “org-only” toward client (tenants inherit or allocate)                                                                                                              |
| **Project** entity            | `id`, clientId, repo binding, capability set, deploy status                                                                                                                                                                    |
| **Capability profile**        | Locked core + optional: `files`, `storage`, `ai`, `email`, `sms`, `otel`, `workflows`, `sandboxes`                                                                                                                             |
| Project create API            | Default: all optional capabilities **on**                                                                                                                                                                                      |
| Migrate plans                 | Keep org limits for tenants; client-level plan for shared quotas (design in ADR)                                                                                                                                               |
| Keep current Shell working    | Feature-flag; no big-bang cutover                                                                                                                                                                                              |
| **Platform data plane**       | Platform control-plane records (clients, projects, environments) live on **db-store** (Postgres). Not shared with customer data.                                                                                               |
| **BYO project database**      | Each project brings its own Postgres connection string at create (`databaseUrl`). Stored encrypted in the platform vault; API returns only `connectionRef` + `hostHint`. Turso/libSQL unsupported (db-store is Postgres-only). |
| **Environment DB override**   | An environment may set its own `databaseUrl` (for example, a separate production DB). Otherwise it inherits the project database.                                                                                              |
| **Shared files/storage pool** | Files and storage share one platform pool, partitioned by `clientId`. Relational project data is never pooled.                                                                                                                 |

**Exit:** APIs + db-store/auth tables (or collections) for client/project; tests; no CF automation yet.

---

### Phase 2 — Console chrome split (3–5 weeks)

**Goal:** Separate **platform console** from **product workspace** Shell.

| Work                     | Notes                                                                                           |
| ------------------------ | ----------------------------------------------------------------------------------------------- |
| Console app              | New consumer (e.g. `apps/console` or `examples/platform-console`) — system_admin + client_admin |
| Move operator surfaces   | Plans CRUD, cross-org usage, platform AI/email/SMS keys, global SSO defaults                    |
| Product Shell            | Tenant users + org admins only; Organization list = memberships, not all orgs                   |
| `system_admin` enter-org | From console only (audit preserved)                                                             |
| Navigation IA            | Console: Clients / Projects / Deploys / Plans / Usage · Workspace: product extensions           |

**Exit:** Operator can manage plans/clients without using product Settings; org Shell no longer lists every org for platform admins.

---

### Phase 3 — Local full stack + upstream map (3–5 weeks)

**Goal:** FDE DX = complete local stack; same URLs as cloud.

| Work                                | Notes                                                                                              |
| ----------------------------------- | -------------------------------------------------------------------------------------------------- |
| `agencyos link` / project-link file | Public ids + apiBase in repo; **token in env**, not git                                            |
| Compose generator                   | Scan `extensions/*/meta.json` + `services/` + enabled capabilities → `docker-compose.agencyos.yml` |
| Upstream registry                   | `local` → container DNS; `cloud` → platform builtin bases                                          |
| Gateway change                      | Resolve upstream from registry (not only loopback spawn)                                           |
| Hybrid hot reload                   | Optional: Bun APIs on host, builtins in Docker                                                     |
| Docs                                | “Local free / cloud billed” cookbook                                                               |

**Exit:** `agencyos dev --docker` runs gateway + builtins + sample extension/service; kits hit `/api/ext/files` against local files container.

---

### Phase 4 — Hidden Cloudflare deploy pipeline (4–8 weeks)

**Goal:** Console owns deploy; users never see Cloudflare.

| Work                       | Notes                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------- |
| Deploy service (internal)  | Builds project image; talks to CF Containers / R2 / DNS APIs with **our** credentials |
| Console “Deploy”           | Status, logs, URL — no Wrangler                                                       |
| Builtin routing in prod    | Project gateway → platform builtin bases (shared or dedicated pool by plan)           |
| Customer workloads         | Provision containers for that project’s Bun APIs + services; wire `/api/ext/<id>`     |
| Plan tiers                 | Shared vs dedicated builtin pools (Pro vs Enterprise)                                 |
| Secrets                    | Project env in console vault; injected at runtime                                     |
| Retire user-facing CF docs | Move Wrangler to `deploy/cloudflare` **internal runbook** only                        |
| **65** reframed            | Internal smoke for platform ops                                                       |

**Exit:** Git push or console deploy produces a live project URL; builtin calls bill against plan; no CF dashboard required for clients.

---

### Phase 5 — Capability packages & scaffold (2–4 weeks, can overlap 3–4)

**Goal:** Console capability config → repo deps.

| Work                    | Notes                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------ |
| Extract kits            | `@agencyos/files`, `@agencyos/ai`, … (clients first; runtimes stay platform/compose) |
| Locked core packages    | auth/db-store stay required                                                          |
| `agencyos init` / sync  | `pnpm add` from capability profile; write config                                     |
| Enforce in gateway/kits | Disabled capability → clear error                                                    |

**Exit:** New project with AI+files only installs those kits; disabled SMS cannot be called.

---

### Phase 6 — AgencyOS rename (2–3 weeks, after **153**)

**Goal:** Brand and identifiers match product.

| Wave | Surface                                                     | Strategy                      |
| ---- | ----------------------------------------------------------- | ----------------------------- |
| A    | Display strings, docs, PRD, tickets                         | Low risk                      |
| B    | npm scope `@agencyos/*`, CLI bin `agencyos`, Python package | Publish aliases or major bump |
| C    | Env `AGENCY_OS_*` with dual-read of `AGENT_OS_*`            | Migration window              |
| D    | Headers `X-AgencyOS-*` dual-read                            | Same                          |
| E    | Collections `agencyos_*` migrate from `agentos_*`           | One-shot migration job        |
| F    | GitHub repo rename + CF Worker rename (internal)            | Ops checklist                 |

**Exit:** New clones use AgencyOS only; dual-read removed after one release.

**Depends on:** ticket **153** (versioning / 0.1 baseline) before breaking waves C–E.

---

### Phase 7 — Portfolio MVPs on the new model (ongoing)

Reframe **88–92**, **162–172** as **client projects** (agency verticals) deployed via console, not as “the platform itself.”

Order unchanged once Phases 2–4 are usable: TrustDesk → … → PMAP → batch-2 apps.

---

## 5. Epic + ticket spine (assigned)

| ID      | Title                                                  | Phase |
| ------- | ------------------------------------------------------ | ----- |
| **179** | Epic: AgencyOS console platform (CF substrate)         | —     |
| **180** | Vision freeze: PRD / concepts / roadmap (ADRs 007–008) | 0     |
| **181** | Client + Project + capability profile APIs             | 1     |
| **182** | Platform console app shell + IA                        | 2     |
| **183** | Move operator plans / usage / keys into console        | 2     |
| **184** | Restrict product Shell org list to memberships         | 2     |
| **185** | Project link file + token                              | 3     |
| **186** | Compose generator from meta + capabilities             | 3     |
| **187** | Gateway upstream registry (local \| platform)          | 3     |
| **188** | Internal CF deploy service + console Deploy UI         | 4     |
| **189** | Shared vs dedicated builtin pools by plan              | 4     |
| **194** | Project environments (development / RC / production)   | 1–4   |
| **195** | Environment deploy targets + promotion                 | 4     |
| **196** | Per-branch previews & static free branch domains       | 4     |
| **197** | Console observability (logs, traces, analytics)        | 4     |
| **198** | Sandboxes capability & runtime (CF Sandbox + Docker)   | 4     |
| **190** | Capability kit packages + `init` sync                  | 5     |
| **191** | Rename wave A–B (brand, packages, CLI)                 | 6     |
| **192** | Rename wave C–E (env, headers, collections)            | 6     |
| **193** | Unblock portfolio MVPs under project model             | 7     |

ADRs: [007-platform-console-cloudflare-substrate.md](./adr/007-platform-console-cloudflare-substrate.md), [008-client-project-tenant-capability.md](./adr/008-client-project-tenant-capability.md), [009-sandboxes-capability-cloudflare-substrate.md](./adr/009-sandboxes-capability-cloudflare-substrate.md).

---

## 6. Risks & non-goals

| Risk                              | Mitigation                                                          |
| --------------------------------- | ------------------------------------------------------------------- |
| Big-bang rewrite stalls portfolio | Phases 0–2 feature-flag; keep single-Shell path until console ships |
| Renaming mid-console              | Freeze rename to Phase 6 after **153**                              |
| CF leak into UX                   | No Wrangler in client docs; console-only deploy                     |
| Disabling “all builtins”          | Locked core mandatory                                               |
| Client vs org confusion           | ADR + glossary; UI labels                                           |
| Multi-instance SSE/events         | Stay single-replica per project until cache-store invalidation      |

**Non-goals (near term):** BYO Cloudflare account for PAYG; multi-region active-active; Next.js host (**30**) before console stability. Default project envs (**development** / **release-candidate** / **production**) are **in scope** via tickets **194**–**195**, and per-branch preview deploys (dynamic deployment URLs + optional static free platform subdomains bound to a branch) are **in scope** via ticket **196**.

---

## 7. Immediate next actions

1. Merge **177/178** PR if not already on `dev`.
2. Implement ticket **180** (wire PRD/concepts/roadmap to ADRs 007–008 — partially started).
3. Then **181** (client/project APIs). Do not start **191** rename before **153**.
4. Portfolio **88+** stays blocked until **193**.
5. Do **not** start rename or portfolio builds until Phase 0–1 land.

---

## 8. Success criteria (platform MVP)

- Client signs up on **console** (no CF UI).
- Creates a **project**, picks capabilities (defaults all on).
- `agencyos link` + `agencyos dev --docker` runs full local stack.
- Deploy from console → live URL; builtins hit **platform** (metered); extensions/services are **project** containers.
- Tenant users use product Shell only; platform admin uses console.
- Branding: AgencyOS (after Phase 6).
