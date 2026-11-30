# 168 — ErpOS MVP (`examples/erpos`)

**Status:** todo

## Goal

Ship **ErpOS**, an SMB ERP lite MVP: items, warehouses, stock moves, sales orders, and an AI exception queue (over-sell / negative stock).

Source: [`.project/portfolio/portfolio-briefs-batch-2.md`](../../portfolio/portfolio-briefs-batch-2.md) — §12 ErpOS.

## Depends on

- Ticket **71** / **121** (tenancy)
- Ticket **76** (db-store query operators) — preferred for listings
- Ticket **85** / **108** (AI) — preferred for exceptions
- Epic **154** — `erpos.*` permissions
- Batch 2 start order: **10th** (broadest domain — last)

## Delivery type

Ops/finance product: multi-org; each company is an org.

## Done when

- [ ] `examples/erpos` + `inventory` / `orders` extensions (Bun)
- [ ] Items + stock adjust + create/fulfill sales order
- [ ] AI or rules+AI exception queue for anomalous orders/stock
- [ ] Seed: 20 SKUs, 2 warehouses, 10 orders including one anomaly
- [ ] README + deploy notes

## Notes

- Purchasing, GL, multi-entity are V1+. Keep MVP inventory + orders only.
- Do not start until the user explicitly asks to build.
