# 171 — InsightOS MVP (`examples/insightos`)

**Status:** todo

## Goal

Ship **InsightOS**, an AI BI/analytics MVP: register CSV/dataset → NL question → aggregate/query plan → chart with citations to columns/rows used.

Source: [`.project/portfolio/portfolio-briefs-batch-2.md`](../../portfolio/portfolio-briefs-batch-2.md) — §15 InsightOS.

## Depends on

- Ticket **71** / **121** (tenancy)
- Tickets **85** / **108** (structured AI)
- Files (**110**+) for CSV upload
- Ticket **74** — preferred for approving risky queries
- Epic **154** — `insightos.*` permissions
- Batch 2 start order: **6th**

## Delivery type

Analytics product: multi-org; datasets are org-scoped.

## Done when

- [ ] `examples/insightos` + `analytics` (+ `services/nl2query` as needed)
- [ ] CSV upload / dataset register + schema preview
- [ ] NL ask → chart/table answer with citation of fields used
- [ ] Seed: SaaS metrics CSV + 5 golden questions in README
- [ ] README + deploy notes

## Notes

- Saved dashboards, scheduled digests, warehouse connectors are V1+.
- Do not start until the user explicitly asks to build.
