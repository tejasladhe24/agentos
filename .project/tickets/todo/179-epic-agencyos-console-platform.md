# 179 — Epic: AgencyOS console platform (Cloudflare substrate)

**Status:** todo  
**Plan:** [agencyos-platform-restructure.md](../../docs/agencyos-platform-restructure.md)  
**ADRs:** [007](../../docs/adr/007-platform-console-cloudflare-substrate.md), [008](../../docs/adr/008-client-project-tenant-capability.md), [009](../../docs/adr/009-sandboxes-capability-cloudflare-substrate.md)  
**Children:** **180**–**198** (includes project environments **194**–**195**, branch previews + static domains **196**, console observability **197**, and sandboxes **198**)

## Goal

Evolve from a single-Shell AgentOS experiment into **AgencyOS Cloud**: a Vercel-like platform console (clients, projects, **environments**, deploys, plans) with **Cloudflare as hidden substrate**, product workspace Shells for tenants, local Docker for FDEs, and platform-hosted builtins (shared or dedicated by plan). Default envs per project: **development**, **release-candidate**, **production**.

## Children (ordered)

| Ticket  | Phase | Title                                                       |
| ------- | ----- | ----------------------------------------------------------- |
| **180** | 0     | Vision freeze: PRD / concepts / roadmap align to ADRs       |
| **181** | 1     | Client + Project + capability profile APIs                  |
| **182** | 2     | Platform console app shell + IA                             |
| **183** | 2     | Move operator plans / usage / keys into console             |
| **184** | 2     | Restrict product Shell org list to memberships              |
| **185** | 3     | Project link file + token                                   |
| **186** | 3     | Compose generator from meta + capabilities                  |
| **187** | 3     | Gateway upstream registry (local \| platform)               |
| **188** | 4     | Internal CF deploy service + console Deploy UI              |
| **189** | 4     | Shared vs dedicated builtin pools by plan                   |
| **194** | 1–4   | Project environments (development / RC / production)        |
| **195** | 4     | Environment deploy targets + promotion                      |
| **196** | 4     | Per-branch preview deployments & static free branch domains |
| **197** | 4     | Console observability (logs, traces, analytics)             |
| **198** | 4     | Sandboxes capability & runtime (CF Sandbox + Docker)        |
| **190** | 5     | Capability kit packages + `init` sync                       |
| **191** | 6     | Rename wave A–B (brand, packages, CLI) — after **153**      |
| **192** | 6     | Rename wave C–E (env, headers, collections) — after **153** |
| **193** | 7     | Unblock portfolio MVPs under project model                  |

## Depends on

- Plans / AI spend (**177**, **178**) — land or park before hardening operator UI in product Settings
- Versioning (**153**) before rename waves **191**–**192**

## Blocks

- Portfolio MVPs **88**–**92**, **162**–**172** until Phase 2+ (prefer Phase 4 for real deploys)
- White-label **126** until client vs tenant branding is clear

## Done when

- [ ] Children through **187** usable for local FDE + console IA
- [ ] **188**–**189**: deploy from console without CF UI
- [ ] Rename complete or explicitly deferred with dual-read plan
- [ ] Portfolio unblocked via **193**
- [ ] Docs + ADRs remain source of truth

## Verify

- Client creates project → link → `dev --docker` → console deploy → tenant login on product Shell only
