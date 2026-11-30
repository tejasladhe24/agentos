# 170 — CollabOS MVP (`examples/collabos`)

**Status:** todo

## Goal

Ship **CollabOS**, project management + collaboration MVP: projects, issues (board + list), comments, and AI daily standup summary from recent activity.

Source: [`.project/portfolio/portfolio-briefs-batch-2.md`](../../portfolio/portfolio-briefs-batch-2.md) — §14 CollabOS.

## Depends on

- Ticket **71** / **121** (tenancy)
- Ticket **85** / **108** (AI) — preferred for standup summary
- Ticket **74** / notifications — preferred
- Epic **154** — `collabos.*` permissions
- Batch 2 start order: **4th**

## Delivery type

Delivery workspace: multi-org; each company/team workspace is an org.

## Done when

- [ ] `examples/collabos` + `projects` extension (Bun)
- [ ] Projects + issues board/list + comments (`@agentos/ui`)
- [ ] AI standup summary view from recent issue activity
- [ ] Seed: 1 project, 2 cycles (or lists), 15 issues with activity
- [ ] README + deploy notes

## Notes

- Sprints automation, docs wiki, GitHub webhooks are V1+.
- Do not start until the user explicitly asks to build.
