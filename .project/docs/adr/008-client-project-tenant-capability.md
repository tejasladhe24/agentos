# ADR 008 — Client, project, tenant (org), and capability

## Status

Accepted

## Context

Today one word — **org** — covers product tenancy, and `system_admin` sees every org inside the product Shell. Plans attach to orgs; there is no deployable **project** entity and no billing **client** above tenants.

The AgencyOS console needs a clear hierarchy so agencies (our customers) can host many end-customers without conflating billing, deploys, and data isolation. Glossary target: [agencyos-platform-restructure.md](../agencyos-platform-restructure.md) §1.2.

## Decision

### Vocabulary

| Term                  | Meaning                                                                                                                    | Maps from today                                               |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| **Platform operator** | Us — runs AgencyOS Cloud / CF substrate                                                                                    | `system_admin`                                                |
| **Client**            | Company with a console account (agency / ISV) — billing, projects, plan tier                                               | _New_ (billing account)                                       |
| **Project**           | Deployable unit: app + `extensions/` + `services/`, capability profile, deploys                                            | _New_ (not today’s single `CONSUMER_PATH` image)              |
| **Tenant**            | Client’s end customer — members, data, org SSO                                                                             | Today’s **org** (`organizations` / `org_id`)                  |
| **Capability**        | Optional platform module enabled on a project (`files`, `storage`, `ai`, `email`, `sms`, `otel`, `workflows`, `sandboxes`) | Partial overlap with plan `extensions` + future package split |
| **Environment**       | Deploy/runtime slice of a project; defaults **development**, **release-candidate**, **production**                         | Tickets **194**–**195** — not a tenant org                    |
| **Locked core**       | Never disable: auth, db-store, gateway/shell glue, minimum events/audit                                                    | Today’s locked builtins subset                                |

### Hierarchy

```text
Platform (AgencyOS Cloud)
└── Client (billing + console login)
    ├── Plan / tier (shared vs dedicated builtins)
    ├── Project(s) (repo link, capabilities)
    │   └── Environments: development · release-candidate · production (+ optional custom)
    └── Tenant org(s) (product data isolation; typically bind to production, others as needed)
```

A solo internal tool may be **one client → one project → one tenant**; the model still holds.

### Capabilities vs builtins

- Project **create** offers enable/disable of **optional** capabilities (default: all on).
- **Locked core** cannot be turned off.
- Capabilities gate which platform APIs kits may call and which Compose/platform services are provisioned — not “delete auth from the universe.”
- Customer CRM/shopping features remain **extensions**, not capabilities.

### Plans

- **Client plan** — commercial tier (PAYG / Pro / Enterprise), shared vs dedicated builtin pool, aggregate quotas.
- **Tenant / org limits** — may still use today’s plan limits (seats, storage, `aiSpendCentsPerMonth`) as allocations under the client.
- Exact inheritance rules are implemented in ticket **181**; this ADR only requires the split to exist conceptually.

### Database model

| Data                                            | Where it lives                                                                                                   |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Platform records (client, project, environment) | Platform **db-store** (`agentos_clients`, `agentos_projects`, `agentos_project_environments`)                    |
| Project relational data                         | **BYO Postgres** from `databaseUrl` at project create (`agentos_project_connections` holds the encrypted record) |
| Environment database                            | Inherits the project DB unless the environment sets its own `databaseUrl`                                        |
| Files and storage                               | **Shared platform pool**, partitioned by `clientId`                                                              |

- The connection string is encrypted with AES-256-GCM using `AGENT_OS_PLATFORM_SECRETS_KEY`. Without that key, project creation fails closed (`503 vault_unavailable`).
- API responses expose only `database: { configured, connectionRef, hostHint }`. The URL is never echoed, including in errors.
- Only Postgres schemes are accepted (`postgres://`, `postgresql://`).
- Runtime wiring from `connectionRef` to per-project db-store and auth instances is tracked in tickets **187** and **188**. This ADR does not decide it.

### Product Shell vs console

- Product Shell session `orgs` list = **memberships** (and operator enter-org only from console).
- Console lists **clients / projects / all tenants** as authorized by role.

## Consequences

- New persistence for `clients`, `projects`, capability profiles (ticket **181**).
- Auth/session may grow `clientId` / `projectId` without removing `orgId`.
- Rename to AgencyOS (tickets **191**–**192**) uses this vocabulary in docs first.
- Do not start portfolio MVPs as “the platform app”; they are projects under a client (ticket **193**).

## Non-goals

- Nested projects under projects.
- Making Stripe Products the source of truth for capabilities (Stripe = money only, later).
- Allowing tenants to enable platform capabilities their client plan forbids.
