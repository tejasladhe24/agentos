# 167 — CrmOS MVP (`examples/crmos`)

**Status:** todo

## Goal

Ship **CrmOS**, a CRM MVP: accounts, contacts, deals pipeline + AI summarize notes into next steps (HITL apply).

Source: [`.project/portfolio/portfolio-briefs-batch-2.md`](../../portfolio/portfolio-briefs-batch-2.md) — §11 CrmOS.

## Depends on

- Ticket **71** / **121** (tenancy)
- Ticket **85** / **108** (AI) — preferred for summaries
- Ticket **74** (HITL/events) — preferred
- Epic **154** — `crmos.*` permissions
- Batch 2 start order: **3rd**

## Delivery type

Sales CRM product: multi-org; each company is an org.

## Done when

- [ ] `examples/crmos` + `crm` extension (Bun)
- [ ] Accounts / contacts / deals board + detail views (`@agentos/ui`)
- [ ] AI activity summary with HITL apply-to-deal fields
- [ ] Seed: 3 accounts, 8 deals, sample notes
- [ ] README + deploy notes

## Notes

- Email sync, sequences, full reporting are V1+. Distinct from sample `crm-helper` extension — this is a full consumer app.
- Do not start until the user explicitly asks to build.
