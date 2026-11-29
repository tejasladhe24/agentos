# 163 — ModelRouter MVP (`examples/modelrouter`)

**Status:** todo

## Goal

Ship **ModelRouter**, a multi-provider LLM router MVP on agentos: model aliases → provider routes with timeout/fallback and per-org usage logging.

Source: [`.project/portfolio/portfolio-briefs-batch-2.md`](../../portfolio/portfolio-briefs-batch-2.md) — §7 ModelRouter.

## Depends on

- Ticket **71** / **121** (tenancy)
- Tickets **108** / **109** (AI providers + BYOK) — preferred
- Ticket **77** / **103** (secrets / tenant integrations) — preferred for provider keys
- Epic **154** — permission groups (`modelrouter.*`)
- Batch 2 start order: **1st**

## Delivery type

Your own horizontal product: multi-org SaaS (each customer is an org). `tenancy.orgs: 'multi'` for demo; `single` OK for one-tenant deploy.

## Done when

- [ ] `examples/modelrouter` scaffolded (`with-service` or Bun-only template as fit)
- [ ] Extension `router`: alias config, chat route, fallback chain, usage log in db-store
- [ ] Admin UI (`@agentos/ui`) for aliases + recent requests
- [ ] Seed: `fast` / `smart` aliases; documented failover test
- [ ] README: how to run + provider env/BYOK notes
- [ ] Deploy notes on existing Cloudflare / Docker path

## Notes

- V1: budgets, playground, semantic cache, traces — out of MVP scope.
- Prefer builtin `ai` + secrets over a second HTTP client stack.
- Do not start until the user explicitly asks to build.
