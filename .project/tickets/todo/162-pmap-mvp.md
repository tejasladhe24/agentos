# 162 — PMAP MVP (`examples/pmap`)

**Status:** todo

## Goal

Scaffold and ship the **PMAP** (AI-native Partner Marketing Automation Platform) MVP as a consumer app on agentos: brand kit ingest → AI campaign kit drafts with citations → HITL review → publish, per the portfolio brief.

Source: [`.project/portfolio/portfolio-briefs.md`](../../portfolio/portfolio-briefs.md) — §6 + Building PMAP on agentos.

Tagline: _The AI-first Partner Marketing Automation Platform for B2B enterprises — next-generation through-channel marketing automation, built for global scale._

## Depends on

- Ticket **71** (tenancy) — strongly preferred before demo data
- Ticket **79** (vector-store) — preferred for brand retrieval; workaround: keyword/filter until ready
- Ticket **85** (structured/multimodal AI) — preferred for kit section schema
- Ticket **74** (events + `hitl.resolved`) — preferred
- Ticket **72** (public routes) — needed for partner portal (V1 follow-up; not blocking vendor-only MVP)
- Ticket **121** (tenancy presets) — preferred
- Epic **154** / tickets **155**–**159** — prefer permission groups over portfolio roles
- Tickets **88**–**92** — start order 6th after the existing portfolio MVPs

## Delivery type

Your own vertical product: demo with multi-org tenancy (each B2B vendor is an org; partners use portal links or partner orgs). Delivered as a single-vendor workspace with `tenancy.orgs: 'single'` when needed.

## Done when

- [ ] `examples/pmap` via create template (`with-service`)
- [ ] Extension `campaign-kits` + Python `services/campaign-kits` (ingest brand, retrieve, draft, cite-check, export)
- [ ] Review queue UI (`@agentos/ui`) + HITL for low-confidence / brand-risk sections
- [ ] Seed: fictional vendor brand kit + 2 campaign briefs
- [ ] README: cited-draft coverage target (70%+) and how to run
- [ ] Deployable on existing Cloudflare / Docker path with demo login

## Notes

- V1 modules (partner portal + co-brand, MDF, leads, deals, attribution) are follow-ups; keep this ticket MVP-scoped to the AI campaign kit builder.
- Do not start until the user explicitly asks to build.
- **RBAC:** prefer epic **154** — declare `pmap.kits.*` (and later `pmap.mdf.*`, …) on the extension catalog and assign via permission groups. Do **not** add membership roles like `channel_marketer` / `partner`.
- Distinct from **92** ChannelGuard (MAP / channel integrity). PMAP is through-channel **marketing** automation (enable partners to campaign), not price-violation monitoring.
