# 166 — LearnOS MVP (`examples/learnos`)

**Status:** todo

## Goal

Ship **LearnOS**, an LMS MVP: upload docs → AI course + quiz draft → HITL edit → publish → enroll → track completion.

Source: [`.project/portfolio/portfolio-briefs-batch-2.md`](../../portfolio/portfolio-briefs-batch-2.md) — §10 LearnOS.

## Depends on

- Ticket **71** / **121** (tenancy)
- Tickets **79** / **85** (vector-store + structured AI) — preferred
- Files (**110**+) for course materials
- Ticket **74** (HITL)
- Epic **154** — `learnos.*` permissions
- Batch 2 start order: **5th**

## Delivery type

L&D product: multi-org (each company is an org); learners are org members.

## Done when

- [ ] `examples/learnos` + `courses` extension (+ author service as needed)
- [ ] AI outline + quiz from uploaded PDF/markdown; review UI
- [ ] Publish, enroll demo users, completion progress view
- [ ] Seed: one security-awareness course from synthetic policy
- [ ] README + deploy notes

## Notes

- SCORM, certificates, learning paths are V1+.
- Do not start until the user explicitly asks to build.
