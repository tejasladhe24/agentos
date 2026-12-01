# ADR 007 — Platform console + Cloudflare as hidden substrate

## Status

Accepted

## Context

AgentOS today is a **single-deployment product Shell**: one consumer image runs Shell + all builtins as loopback children, and Cloudflare is an operator-visible adapter (`deploy/cloudflare`, Wrangler, Worker names). That fits an internal experiment; it does not fit a **Vercel-like multi-agency cloud** where:

- Operators and client admins use a **control plane** (console).
- Tenant users use a **product workspace** Shell.
- FDEs get full **local Docker** for free, then deploy onto **platform** builtins (metered).
- Infrastructure (Cloudflare Containers, R2, DNS, Workers) must stay **invisible** — like AWS behind Vercel.

See [agencyos-platform-restructure.md](../agencyos-platform-restructure.md).

## Decision

1. **Two product surfaces**
   - **Platform console** — clients, projects, capabilities, plans, deploys, cross-tenant usage; `system_admin` and scoped client admins.
   - **Product workspace** — tenant (`org`) users and org admins; memberships only (no “all orgs” list for platform admins).

2. **Cloudflare is substrate only**
   - Our CF account(s) power Containers, R2, edge, Email Routing as needed.
   - Clients never open Wrangler, the Cloudflare dashboard, or CF-branded docs for normal SaaS.
   - Console (or an internal deploy service) calls CF APIs. Adapter code stays under `deploy/cloudflare/` as an **internal** runbook.

3. **Builtin hosting topology**
   - **Default (Pro / PAYG):** shared builtin fleets; soft multi-tenant isolation (`org_id`, key prefixes, plan meters).
   - **Enterprise:** optional dedicated builtin pools (containers / DB / buckets).
   - Customer **extensions** and **services** are always **per-project** workloads, not shared with other clients’ code.

4. **Stable public paths, env-specific upstreams**
   - Kits and browsers keep `/api/ext/<id>/*` (and `/_service` mounts).
   - Gateway resolves upstreams via a registry: **local** → Compose/DNS; **cloud** → platform builtin bases + project containers.

5. **Local vs cloud cost**
   - Local: full stack via Compose (or hybrid hot-reload) — no platform bill.
   - Cloud: builtins → platform (plan limits); project APIs/services → that project’s deploy.

6. **Data plane split**
   - **Platform control plane** (clients, projects, environments, connection vault) runs on **db-store** (Postgres). It is platform-owned and never holds customer data.
   - **Project relational data** uses a **BYO Postgres** connection string that the client supplies at project init. We never pool customer relational DBs. Connection strings are encrypted at rest and never returned by the API.
   - **Files and storage** use a **shared platform pool** partitioned by `clientId`. This is the only shared data pool for clients.
   - Turso/libSQL is out of scope because db-store is Postgres-only.

7. **Portable core remains**
   - Image + host-agnostic gateway stay the runtime contract.
   - Other clouds (`deploy/gcp`, `deploy/k8s`) stay valid adapters; Cloudflare is the **default operated** substrate, not a hard lock-in of `@agentos/core`.

## Consequences

- Operator UIs (plans CRUD, platform keys, global usage) move out of the product Shell Settings into the console (tickets **182**–**184**).
- `agentos start` spawning every builtin beside every project becomes the **local/dev** or transitional path; production projects point builtins at the platform fleet (tickets **187**–**189**).
- User-facing deploy docs must not teach Wrangler; ticket **65** is internal smoke only.
- Portfolio MVPs (**88**–**92**, **162**–**172**) are **client projects** on this model — blocked until console/project basics exist (epic **179**).

## Non-goals (near term)

- BYO Cloudflare/AWS account for PAYG clients.
- Multi-region active-active.
- Showing Cloudflare branding in the console.

Note: Per-branch preview deployments (immutable dynamic URLs per deploy + optional free static platform subdomains bound to a branch) are **in scope** via ticket **196**, routed via wildcard DNS + edge Worker routing on our hidden CF substrate.
