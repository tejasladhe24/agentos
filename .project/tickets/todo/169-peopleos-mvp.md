# 169 — PeopleOS MVP (`examples/peopleos`)

**Status:** todo

## Goal

Ship **PeopleOS**, an HRMS MVP: employee directory + leave request → manager HITL approve → balance update.

Source: [`.project/portfolio/portfolio-briefs-batch-2.md`](../../portfolio/portfolio-briefs-batch-2.md) — §13 PeopleOS.

## Depends on

- Ticket **71** / **121** (tenancy)
- Ticket **74** (HITL) + notifications (**73**) — preferred
- Epic **154** — `peopleos.*` permissions
- Batch 2 start order: **8th**

## Delivery type

HR product: multi-org; employees are org members (or linked profiles).

## Done when

- [ ] `examples/peopleos` + `hr` extension (Bun)
- [ ] Employee directory UI + leave request form
- [ ] Manager approve/deny via HITL (or in-app approval wired to hitl)
- [ ] Leave balance updates + audit trail
- [ ] Seed: 12 employees, balances, 3 pending requests
- [ ] README + deploy notes

## Notes

- Onboarding, org chart, time tracking, handbook Q&A are V1+.
- Do not start until the user explicitly asks to build.
