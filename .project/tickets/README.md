# Tickets

Work items live in status folders. **Do them in numeric order** (filename prefix).

| Status          | Folder         |
| --------------- | -------------- |
| Backlog / ready | `todo/`        |
| Active          | `in-progress/` |
| Finished        | `done/`        |

### Agent status rules

1. When implementation **starts**, move the ticket `todo/` → `in-progress/` and set `**Status:** in-progress`.
2. When implementation **finishes**, leave the ticket in `in-progress/`. **Do not** move it to `done/`.
3. Only the **ticket reconciliation** process moves tickets into `done/` (and updates `**Status:** done`).

Agents must never promote tickets to `done/` themselves.

## Order (1 → 30)

1. Reset legacy workspace
2. Scaffold monorepo
3. Core package exports
4. Comlink SDK
5. Shell UI skeleton
6. Extension host iframes
7. Client hooks
8. Extension Manager
9. Command palette / toasts
10. Vite plugin scanner
11. Virtual registry
12. Virtual iframe entries
13. Gateway proxy
14. Agent control plane
15. Builtin auth
16. Builtin db-store
17. Builtin cache-store
18. Builtin ai
19. Supporting builtins
20. API kit app + loadRoutes
21. API kit auth
22. API kit store
23. Remaining API kit domains
24. Python `agentos` package
25. Sample crm-helper
26. Sample invoice-bot + service
27. CLI `agentos dev`
28. `.project` docs
29. E2E verification
30. (Later) Next.js host adapter spike
31. Install agent skills + ADR (pnpm workspaces / Bun runtime) — **done** (setup)
32. `.project` docs — **done** (setup)
33. Global + extension env config (`@t3-oss/env-core`) — keys export + app extend
34. Extension icons via `meta.json` (replace hardcoded Activity Bar `CubeIcon`)
35. Custom icon for sample `crm-helper`
36. Custom icon for sample `invoice-bot`
37. Custom icon for sample `demo`
38. Activity Bar primary (top→bottom) + secondary (bottom→top, builtins only)
39. Contextual sidebar (per active extension) + Shell panels (manager / HITL) in left sidebar
40. App-level `ui/dashboard.tsx` Home surface (mountShell dashboard option)
41. Chore: git / package metadata + README refresh
42. CLI package: scaffold client app (`create` / `init`, CRA / shadcn-init style)
43. Auth gate routes (`/login` `/register` `/reset-password`) + `agentos.config.ts`
44. Branding in `agentos.config.ts` + `/_public` consumer assets
45. Organize Shell components/hooks/lib by feature (auth, ui-contribs, …)
46. Hide empty active-extension UI contrib hosts + Home `ui/dashboard-sidebar.tsx`
47. Shell topbar (sidebar toggle, branding, settings stub)
48. Builtin `settings` extension + topbar Settings opens it
49. Shell not-found (404) page for unknown SPA paths
50. Auth account settings panel (profile / roles / security — not just sign-out)
51. Chore: monorepo clean + Python uv sync on install
52. Ticket reconciliation: promote covered in-progress → done — **done** (43–51 → `done/`)
53. Production gateway handlers (Request/Response) — portable; Vite adapts — **done**
54. CLI `agentos start` (production process + static Shell) — **done**
55. Auth production hardening (secret, secure cookies, no demo seed) — **done**
56. Auth Postgres backend (ephemeral-disk safe) — **done**
57. Files S3-compatible backend (R2 / S3 / GCS via env) — **done**
58. Root Dockerfile + `.dockerignore` (portable image) — **done**
59. Deploy layout + portable runbook (`deploy/`; migration notes) — **done**
60. Persist extension enable-state (db-store) — **done**
61. Durable HITL / notifications state (scale readiness) — **done**
62. `deploy/cloudflare` Worker + Containers adapter (thin; disposable) — **done**
63. Cloudflare CI deploy workflow — **done**
64. Cloudflare deploy smoke checks (runbook; live curls → **65**) — **done**
65. Execute Cloudflare live smoke against deployed `BASE_URL`
66. Ticket reconciliation: promote covered in-progress → done — **done** (53–63 → `done/`)
67. Extension iframe production CSS links — **done**
68. Deploy workflow command smoke (`pnpm run ci`) — **done**
69. GitHub Actions Node 22 for Wrangler — **done**
70. Solo freelancer portfolio + $5k–$10k pipeline (personal; not AgentOS platform)
71. Tenancy: org model + org-scoped db-store — **done**
72. Public (unauthenticated) extension routes — **done**
73. Notifications: email and SMS delivery channels — **done**
74. Durable event queue + job scheduler (+ `hitl.resolved`) — **done**
75. Auth: SAML/OIDC SSO + role admin API — **done**
76. db-store query operators, sort, and indexes — **done**
77. Per-tenant credential vault (secrets) — **done**
78. OAuth connect + inbound webhook kits — **done**
79. `vector-store` builtin (pgvector) — **done**
80. Worker service type (long jobs / headless browser) — **done**
81. cache-store Redis backend — **done**
82. SDK parity: files, events, audit, secrets, notifications — **done**
83. `meta.json`: Bun API + linked Python service per extension — **done**
84. db-store bulk insert + retention/TTL — **done**
85. AI: structured JSON output + file/image inputs — **done**
86. Inbound email per org — **done**
87. Retention policies + subject deletion — **done**
88. TrustDesk MVP (`examples/trustdesk`)
89. CloseDesk MVP (`examples/closedesk`)
90. VendorGate MVP (`examples/vendorgate`)
91. PlacementOS MVP (`examples/placementos`)
92. ChannelGuard MVP (`examples/channelguard`)
93. Ticket reconciliation: promote covered in-progress → done — **done** (71–87 → `done/`)
94. Upgrade Node dependency to v24 — **done**
95. Proper loading states (extension frames, HostProvider, HITL/invoice fetch, gateway stream) — **done**
96. Files Drive-style UI (fully functional) — **done**
97. Audit Activity manager UI (fully functional) — **done**
98. Secrets manager UI (fully functional) — **done**
99. Email manager UI (send + receive, fully functional) — **done**
100. Python store org context + invoice-bot tenancy fix — **done**
101. Extension-registered Settings — **done**
102. Shell keep views mounted — **done**
103. Tenant integrations foundation (BYOK: per-org records + vault refs, env fallback) — **done**
104. User-owned secrets in the vault (personal OAuth tokens) — **done**
105. Email + SMS sending BYOK (Resend / Cloudflare / Twilio) — **done**
106. Inbound email via Resend (platform + BYOK, webhook auto-registration); remove Mailgun — **done**
107. Inbound email via Cloudflare Email Worker (platform default) — **done**
108. AI: real model providers (platform env) — **done**
109. AI BYOK (per-org provider keys) — **done**
110. Files: storage mounts foundation (adapters, `files://` refs, sidebar mounts) — **done**
111. Files: S3-compatible org mounts (presets) — **done**
112. Files: UploadThing + Vercel Blob org mounts — **done**
113. Files: personal mounts + Google Drive — **done**
114. Files: OneDrive + SharePoint personal mounts — **done**
115. (Later) Inbound email via an org's own Cloudflare account
116. (Later) Files: more storage adapters (Dropbox, Box, Azure, …)
117. (Later) Files: bulk move between mounts
118. (Later) Per-org OAuth app credentials
119. Files: streaming uploads and a higher upload cap
120. Files: UploadThing listing from the index + SDK cleanup
121. Tenancy: operators, org admins, `orgs` single|multi, domain join requests — **done**
122. Ticket reconciliation: promote covered in-progress → done — **done** (94–114 → `done/`)
123. Per-org SSO connections — **done**
124. Per-org plans and feature toggles — **done**
125. Usage metering, limits, and billing hooks for platform keys — **done**
126. (Later) Per-org white-label
127. Settings UI: Field-based layout for Files, AI, Email, and SMS — **done**
128. Role-scoped Activity Bar, per-user email sender, and Organization/Roles/Members tables — **done**
129. Standardize forms on TanStack Form + Zod — **done**
130. Turborepo remote cache for CI and deploys — **done**
131. Docker builder runs pnpm on Node 24 — **superseded** by 132
132. Upgrade to pnpm 12 and drop Node from the Docker builder — **done**
133. Ticket reconciliation: promote covered in-progress → done — **done** (127–130, 132 → `done/`)
134. Right sidebar UI contribution entrypoint (`ui/right-sidebar`) and Files details migration — **done**
135. Shell routing with TanStack Router (URL-addressable views, nested shell layout) — **done**
136. Full-page views for Approvals and Extensions Manager — **done**
137. Right-side sheet panel UI contribution entrypoint (`ui/right-sheet`) — **done**
138. Notifications extension right-sheet UI (`/recent` inbox) — **done**
139. Extension error & warning reporting to Notifications API (`/recent`) — **done**
140. Durable functions runtime (approval-gated, event-driven) on db-store — **done**
141. Events builtin: auth, org scope, and hardened routes (security prerequisite for 142) — **done**
142. Extension UI event bus (Shell-brokered pub/sub; replaces direct cross-extension wiring) — **done**
143. Replace `BroadcastChannel` hooks with bus-backed shared state — **done**
144. Remove direct cross-extension calls from extension UIs (`host.auth` / `host.notifications` / `host.files`) — **done**
145. Shell and extension performance: HITL events, lazy frames, theme without reload — **done**
146. UI and code consistency cleanup (tech debt audit) — **done**
147. Auth: email verification for email/password sign-up — **done**
148. Storage: remove SQLite defaults and use Postgres only — **done**
149. Deployed email/SMS: forward provider env to the container and fail closed without a provider — **done**
150. Auth: put every new account in an organization (invite email + default org on sign-up) — **done**
151. Ticket reconciliation: promote covered in-progress → done — **done** (136–139, 141–149 → `done/`)
152. Wait for backend readiness on boot — **done**
153. Platform versioning and release rules (v0.1 baseline)
154. **Epic:** Canonical RBAC, permission groups, and impersonation — **done** (reconciled in **173**)
155. Fixed system/org roles (`system_admin`, `org_admin`, `org_member`) — **done**
156. Extension permission catalogs (`meta.json` resource + actions) — **done**
157. Per-org permission groups (assign catalog rules to users) — **done**
158. Permission policy editor + `<Can>` UI boundary — **done**
159. Permission API enforcement pass — **done**
160. User impersonation (`system_admin` any user; `org_admin` same-org members only) — **done**
161. Chore: Secrets page centered max-width layout (match Approvals) — **done**
162. PMAP MVP (`examples/pmap`) — AI-native partner marketing automation
163. ModelRouter MVP (`examples/modelrouter`) — multi-provider LLM router
164. StudioOS MVP (`examples/studioos`) — AI content (image+) generator + CMS
165. VoiceDesk MVP (`examples/voicedesk`) — custom voice AI agents
166. LearnOS MVP (`examples/learnos`) — LMS
167. CrmOS MVP (`examples/crmos`) — CRM
168. ErpOS MVP (`examples/erpos`) — ERP lite
169. PeopleOS MVP (`examples/peopleos`) — HRMS
170. CollabOS MVP (`examples/collabos`) — project management + collaboration
171. InsightOS MVP (`examples/insightos`) — AI BI / analytics
172. KnowledgeOS MVP (`examples/knowledgeos`) — KMS
173. Ticket reconciliation: promote covered in-progress → done — **done** (121, 123, 154–160 → `done/`)
174. Org full-text search (db-store FTS) — **done**
175. Observability (OTEL traces + AI eval logs) — **done**
176. Ticket reconciliation: promote covered in-progress → done — **done** (124, 125, 140, 150, 152, 161, 174, 175 → `done/`)
177. Plans comparison matrix (Settings → Plan feature×plan table)
178. Platform AI limits as USD spend credits (`aiSpendCentsPerMonth`)
179. **Epic:** AgencyOS console platform (Cloudflare substrate) — children **180**–**198**
180. AgencyOS vision freeze (PRD / concepts / roadmap + ADRs 007–008)
181. Client + Project + capability profile APIs
182. Platform console app shell + IA
183. Move operator plans / usage / keys into console
184. Restrict product Shell org list to memberships
185. Project link file + token
186. Compose generator from meta + capabilities
187. Gateway upstream registry (local | platform)
188. Internal CF deploy service + console Deploy UI
189. Shared vs dedicated builtin pools by plan
190. Capability kit packages + `init` sync
191. Rename wave A–B (AgencyOS brand, packages, CLI) — after **153**
192. Rename wave C–E (env, headers, collections) — after **153**
193. Unblock portfolio MVPs under project model
194. Project environments (development / release-candidate / production defaults)
195. Environment deploy targets + promotion (dev → RC → production)
196. Per-branch preview deployments & static free branch domains (dynamic URL per deploy + optional static branch alias)
197. Console observability (logs, traces, and analytics views)
198. Sandboxes capability & runtime (Cloudflare Sandbox + local Docker)

**Open:** `todo/` — **29**, **30**, **65**, **70**, **88**–**92**, **115**–**120**, **126**, **153**, **162**–**172**, **179**–**198**. `in-progress/` — **177**, **178**.

**AgencyOS platform (epic 179):** **180** → **181** (+ **194** env model) → **182**–**184** → **185**–**187** → **188**–**189** → **195** (promote) → **196** (branch previews + static branch domains) → **197** (console observability) → **198** (sandboxes) → **190** → **191**–**192** (after **153**) → **193**. Plan: [agencyos-platform-restructure.md](../docs/agencyos-platform-restructure.md). ADRs: [007](../docs/adr/007-platform-console-cloudflare-substrate.md), [008](../docs/adr/008-client-project-tenant-capability.md), [009](../docs/adr/009-sandboxes-capability-cloudflare-substrate.md). Portfolio MVPs **88**–**92**, **162**–**172** are **blocked** until **193** (prefer Phase 2+ of epic **179**).

**Event bus / tech debt (audit):** **141**–**146** done (reconciled in **151**).

**BYOK + storage mounts:** **103**–**114** done (reconciled in **122**). Later: **115**–**118**. Follow-ups: **119** (streaming uploads), **120** (UploadThing index listing).

**Delivery types / tenancy:** **121** / **123** / **124** / **125** done (reconciled in **173** / **176**). **126** later. Product MVPs **88**–**92** declare tenancy and prefer **121**.

**Canonical RBAC (epic 154):** **155** → **156** → **157** → **158** / **159** → **160** — **done** (reconciled in **173**). Roles: `system_admin`, `org_admin`, `org_member`. **126** should assume fixed roles + permission groups (not portfolio roles).

**Deploy order:** **53 → 54 → 55 → 56 → 57 → 58 → 59 → 62 → 63 → 64** (done through **64**); **60** / **61** / **67**–**69** done; finish files durability via **65** after enabling R2.

**Portfolio platform capabilities:** **71**–**87** done (reconciled in **93**). Product MVPs **88 → 89 → 90 → 91 → 92 → 162** (PMAP) then batch 2 **163 → 172 → …** — **blocked on epic 179 / ticket 193** (AgencyOS project model). See [portfolio-briefs-batch-2.md](../portfolio/portfolio-briefs-batch-2.md), [portfolio-briefs.md](../portfolio/portfolio-briefs.md). Do not start build tickets until the user explicitly asks.

**Runtime policy:** Node ≥ 24 for pnpm tooling; `pnpm install` for the monorepo; `bun run` / `bun` for all TS/JS services (never Node as a service runtime).

**Agents:** load `agentos-architecture` + `agentos-ticket-planner` before planning any remaining todo ticket.
