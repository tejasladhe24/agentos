# AgentOS — project docs

**Read [concepts.md](./concepts.md) first** before planning or implementing any ticket.

| Doc                                                                    | Purpose                                                                                 |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| [concepts.md](./concepts.md)                                           | Glossary: extension vs service vs package boundaries                                    |
| [architecture.md](./architecture.md)                                   | System design, gateway, builtins, Comlink                                               |
| [codebase-and-deployment.md](./codebase-and-deployment.md)             | Plain-language map of the repo + how deploy works                                       |
| [deploy runbook](../../deploy/README.md)                               | Portable image + env contract; per-cloud adapters                                       |
| [prd.md](./prd.md)                                                     | Product intent for this experiment                                                      |
| [agencyos-platform-restructure.md](./agencyos-platform-restructure.md) | Audit + phased plan: console, CF substrate, AgencyOS rename                             |
| [roadmap.md](./roadmap.md)                                             | Delivery phases ↔ tickets                                                               |
| [packages.md](./packages.md)                                           | `@agentos/core` exports and Python `agentos`                                            |
| [extensions.md](./extensions.md)                                       | Convention guide for `extensions/<id>/`                                                 |
| [services.md](./services.md)                                           | Decoupled services under `services/<id>/` (any language)                                |
| [builtins.md](./builtins.md)                                           | Driving & supporting platform extensions                                                |
| [skills.md](./skills.md)                                               | Agent skills (custom + third-party)                                                     |
| [adr/](./adr/)                                                         | Architecture Decision Records (incl. **007** console/CF, **008** client/project/tenant) |
| [cookbook/](./cookbook/)                                               | Step-by-step how-tos                                                                    |
| [cookbook/create-client-app.md](./cookbook/create-client-app.md)       | `agentos create` from `templates/`                                                      |
| [cookbook/per-org-sso.md](./cookbook/per-org-sso.md)                   | Per-org OIDC/SAML SSO (Okta, Entra, Google, …)                                          |
| [cookbook/durable-functions.md](./cookbook/durable-functions.md)       | Event-triggered durable functions + HITL waits                                          |
| [cookbook/ai-via-builtin.md](./cookbook/ai-via-builtin.md)             | Products call AI only via builtin (ModelRouter / 125)                                   |
| [cookbook/usage-billing-hooks.md](./cookbook/usage-billing-hooks.md)   | Plans meters, limits, CSV export, billing events (125)                                  |
| [cookbook/org-search.md](./cookbook/org-search.md)                     | Org full-text search over db-store (174)                                                |
| [cookbook/observability.md](./cookbook/observability.md)               | OTEL traces + AI eval logs (175)                                                        |

Tickets live in [../tickets/](../tickets/) (`todo` → `in-progress` → `done`).
