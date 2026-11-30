# Portfolio briefs batch 2: horizontal AI + enterprise systems on agentos

Ten additional portfolio products. Batch 1 ([portfolio-briefs.md](./portfolio-briefs.md)) is vertical wedges (TrustDesk → PMAP). This batch covers **AI infrastructure / media / voice** and **classic enterprise systems** rebuilt as AgentOS consumer apps with an AI-native core wedge each.

Shared rules: org tenancy (`71` / `121`), permission groups (epic `154`), `@agentos/ui`, Bun APIs + decoupled **services** (Python / Rust / Go / …) for inference, media, and other high-performance work, no portfolio membership roles. Do not start build tickets until the user explicitly asks.

## On this page

- [Compare batch 2](#compare-batch-2)
- [7. ModelRouter (LLM router)](#7-modelrouter-llm-router)
- [8. StudioOS (AI content + CMS)](#8-studioos-ai-content-videoaudioimage--cms)
- [9. VoiceDesk (voice AI agents)](#9-voicedesk-custom-voice-ai-agents)
- [10. LearnOS (LMS)](#10-learnos-learning-management)
- [11. CrmOS (CRM)](#11-crmos-customer-relationship)
- [12. ErpOS (ERP)](#12-erpos-enterprise-resource)
- [13. PeopleOS (HRMS)](#13-peopleos-hr-management)
- [14. CollabOS (projects + collaboration)](#14-collabos-project-management--collaboration)
- [15. InsightOS (AI BI / analytics)](#15-insightos-ai-bi--analytics)
- [16. KnowledgeOS (KMS)](#16-knowledgeos-knowledge-management)
- [Start order and tickets](#start-order-and-tickets)

## Compare batch 2

| #   | Product     | Buyer                   | Core MVP wedge                                        | Effort (MVP→V1) | Ticket |
| --- | ----------- | ----------------------- | ----------------------------------------------------- | --------------- | ------ |
| 7   | ModelRouter | Platform / AI eng leads | Multi-provider chat route + fallback + usage log      | 2–4 wks         | 163    |
| 8   | StudioOS    | Marketing / content ops | Text→image (or audio) generate → review → CMS library | 3–5 wks         | 164    |
| 9   | VoiceDesk   | CX / ops                | Configure voice agent → phone/WebRTC test call        | 3–5 wks         | 165    |
| 10  | LearnOS     | L&D / training          | Course + AI quiz from docs → enroll → progress        | 3–5 wks         | 166    |
| 11  | CrmOS       | Sales leaders           | Accounts/contacts/deals + AI activity summary         | 3–5 wks         | 167    |
| 12  | ErpOS       | Ops / finance (SMB)     | Items + orders + inventory adjust + AI exception      | 4–6 wks         | 168    |
| 13  | PeopleOS    | HR / people ops         | Employee directory + leave request HITL               | 3–5 wks         | 169    |
| 14  | CollabOS    | Product / delivery      | Projects/tasks + AI standup summary                   | 3–5 wks         | 170    |
| 15  | InsightOS   | RevOps / analytics      | Connect CSV/store → NL question → cited chart         | 3–5 wks         | 171    |
| 16  | KnowledgeOS | IT / enablement         | Ingest docs → ask with citations → article draft      | 3–5 wks         | 172    |

> Batch 2 starts **after** batch 1 MVPs are underway or deferred by explicit priority. Suggested build order inside batch 2: **163 → 172 → 167 → 170 → 166 → 171 → 164 → 169 → 165 → 168** (router and KMS unlock others; ERP last as broadest domain).

---

## 7. ModelRouter: LLM router

Multi-provider LLM gateway for teams that already juggle OpenAI, Anthropic, Gemini, and local/OpenAI-compatible endpoints. Buyers pay for LiteLLM Cloud, Portkey, Helicone, OpenRouter — or run fragile custom proxies.

- **Buyer:** Head of AI / platform engineering at a product company
- **Users:** App developers, agents, ops (budgets)
- **Core wedge:** Unified `/v1/chat/completions`-style route: model alias → provider, timeout, fallback chain, org usage log
- **V1 modules:** Key vault per provider (BYOK), spend budgets + alerts, prompt playground, request traces, semantic cache
- **AgentOS:** `examples/modelrouter` + extension `router` (Bun) calling builtin `ai` + secrets; optional Python for eval harness. Permissions `modelrouter.route.*`, `modelrouter.admin.*`
- **Demo seed:** Two mock providers (or platform + one BYOK), aliases `fast` / `smart`, forced failover test

---

## 8. StudioOS: AI content (video/audio/image) + CMS

Marketing and content ops need generate → brand review → library → publish. Point tools (Midjourney, ElevenLabs, Runway) don’t share a CMS with approvals.

- **Buyer:** Head of Content / Brand at mid-market B2B or D2C
- **Users:** Creators, brand reviewers, publishers
- **Core wedge:** Prompt → generate **image** (platform/BYOK) → HITL approve → save to media library with metadata (MVP); audio or short video stub in V1
- **V1 modules:** Collections/tags CMS, audio TTS, short video job worker, public asset links, brand kit constraints
- **AgentOS:** `examples/studioos` + `media-studio` (Python worker for generation) + `cms` (Bun). files + hitl + events + ai. Permissions `studioos.media.*`, `studioos.cms.*`
- **Demo seed:** Brand colors/logo rules + 5 prompts; approved assets in library

---

## 9. VoiceDesk: custom voice AI agents / assistants

Contact centers and ops teams want branded voice agents without stitching STT/TTS/LLM and telephony themselves (Retell, Vapi, Bland competitors).

- **Buyer:** VP CX / Ops at SMB–mid market
- **Users:** Bot builders, supervisors, agents (handoff)
- **Core wedge:** Agent config (system prompt, tools stubs, voice) → browser WebRTC or recorded test call → transcript + HITL tool approval
- **V1 modules:** Phone number inbound (BYOK Twilio), warm transfer, multi-agent routing, eval set, analytics
- **AgentOS:** `examples/voicedesk` + `voice-agents` (Bun config) + `services/voice-runtime` (Python: STT/TTS/LLM loop). secrets + notifications + hitl + audit. Permissions `voicedesk.agents.*`, `voicedesk.calls.*`
- **Demo seed:** “Appointment reschedule” agent with 2 tools (lookup, book stub)

---

## 10. LearnOS: LMS

L&D still buys Cornerstone/Docebo or runs Moodle while course authoring lags. AI wedge: turn existing docs into a course + quiz.

- **Buyer:** Head of L&D / Enablement
- **Users:** Authors, learners, managers
- **Core wedge:** Upload policy/PDF → AI outlines modules + quiz → HITL edit → publish course → enroll demo users → track completion
- **V1 modules:** SCORM stub, learning paths, due dates, manager dashboard, certificates
- **AgentOS:** `examples/learnos` + `courses` (Bun) + `services/course-author` (Python). files + vector-store + ai + hitl. Permissions `learnos.courses.*`, `learnos.enroll.*`
- **Demo seed:** One security-awareness course from synthetic policy PDF

---

## 11. CrmOS: CRM

Classic sales CRM (HubSpot/Salesforce lite) with an AI activity/meeting summary wedge — not a full enterprise CRM clone.

- **Buyer:** Sales leader at 10–200 person B2B team
- **Users:** AEs, managers, ops
- **Core wedge:** Accounts, contacts, deals pipeline board + AI summarize notes/emails into next steps (HITL apply)
- **V1 modules:** Tasks/sequences stub, email sync (inbound), reports, public deal room link
- **AgentOS:** `examples/crmos` + `crm` (Bun). db-store + ai + hitl + events + audit. Permissions `crmos.accounts.*`, `crmos.deals.*`
- **Demo seed:** 3 accounts, 8 deals across stages, sample note threads

---

## 12. ErpOS: ERP

SMB ERP lite: catalog, sales orders, inventory — not full SAP. AI wedge: flag anomalous orders / stockouts.

- **Buyer:** Ops or finance lead at product SMB
- **Users:** Warehouse, sales ops, finance
- **Core wedge:** Items + warehouses + stock moves + sales order create/fulfill + AI exception queue (over-sell, negative stock)
- **V1 modules:** Purchasing POs, basic GL export, multi-warehouse transfer, supplier list
- **AgentOS:** `examples/erpos` + `inventory` + `orders` (Bun); optional Python for anomaly scoring. Permissions `erpos.items.*`, `erpos.orders.*`, `erpos.stock.*`
- **Demo seed:** 20 SKUs, 2 warehouses, 10 orders including one anomaly

---

## 13. PeopleOS: HRMS

HRIS lite for directory, time off, and basic employee records — AI later for policy Q&A (can reuse KnowledgeOS patterns).

- **Buyer:** HR lead at 50–500 person company
- **Users:** Employees, managers, HR admins
- **Core wedge:** Employee directory + leave request → manager HITL approve → balance update
- **V1 modules:** Onboarding checklist, documents vault, org chart, time tracking stub, AI handbook Q&A
- **AgentOS:** `examples/peopleos` + `hr` (Bun). db-store + files + hitl + notifications + audit. Permissions `peopleos.employees.*`, `peopleos.leave.*`
- **Demo seed:** 12 employees, leave balances, 3 pending requests

---

## 14. CollabOS: project management and collaboration

Linear/Asana/Jira-class delivery workspace with AI standup and risk summary.

- **Buyer:** Eng/product manager at product team
- **Users:** PMs, ICs, leads
- **Core wedge:** Projects, issues/tasks (board + list), comments + AI daily standup summary from recent activity
- **V1 modules:** Cycles/sprints, docs pages, @mentions notifications, github webhook stub, workload view
- **AgentOS:** `examples/collabos` + `projects` (Bun). db-store + ai + events + notifications + audit. Permissions `collabos.projects.*`, `collabos.issues.*`
- **Demo seed:** 1 project, 2 cycles, 15 issues with activity

---

## 15. InsightOS: AI BI / analytics

Natural-language analytics over warehouse-lite data (CSV + db-store metrics) with cited answers — Think “Hex + AI” lite, not full Looker.

- **Buyer:** RevOps / analytics lead
- **Users:** Analysts, managers (consume dashboards)
- **Core wedge:** Upload CSV / register dataset → ask NL question → SQL-or-aggregate plan → chart + citation of rows/columns used
- **V1 modules:** Saved dashboards, scheduled digest email, row-level org filters, metric catalog, anomaly alerts
- **AgentOS:** `examples/insightos` + `analytics` (Bun) + `services/nl2query` (Python). files + ai + hitl (for dangerous queries) + events. Permissions `insightos.datasets.*`, `insightos.query.*`
- **Demo seed:** SaaS metrics CSV (signups, revenue) + 5 golden questions

---

## 16. KnowledgeOS: KMS

Internal knowledge base with RAG Q&A and article drafting — Notion/Guru/Confluence wedge with citations.

- **Buyer:** IT / Enablement / Support lead
- **Users:** Authors, all employees (ask), support agents
- **Core wedge:** Ingest markdown/PDF → chunk/embed → ask with citations → draft article from thread (HITL publish)
- **V1 modules:** Spaces/permissions, verify-stale workflow, Slack/email ask stub, public help center subset
- **AgentOS:** `examples/knowledgeos` + `knowledge` (Bun) + `services/kms-rag` (Python). files + vector-store + ai + hitl + audit. Permissions `knowledgeos.articles.*`, `knowledgeos.ask.*`
- **Demo seed:** 8 synthetic runbooks; “How do I reset VPN?” cited answer

---

## Start order and tickets

| Order | Ticket | Example app   |
| ----- | ------ | ------------- |
| 1     | 163    | `modelrouter` |
| 2     | 172    | `knowledgeos` |
| 3     | 167    | `crmos`       |
| 4     | 170    | `collabos`    |
| 5     | 166    | `learnos`     |
| 6     | 171    | `insightos`   |
| 7     | 164    | `studioos`    |
| 8     | 169    | `peopleos`    |
| 9     | 165    | `voicedesk`   |
| 10    | 168    | `erpos`       |

Depends on platform: tenancy **71**/**121**, AI **108**/**109**, files mounts **110**+, vector-store **79**, HITL/events **74**, public routes **72** (StudioOS/VoiceDesk/LearnOS/KnowledgeOS as needed), epic **154** for permissions. VoiceDesk and StudioOS video may need worker **80** / durable jobs **140**.
