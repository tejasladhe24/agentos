# 172 — KnowledgeOS MVP (`examples/knowledgeos`)

**Status:** todo

## Goal

Ship **KnowledgeOS**, a KMS MVP: ingest docs → RAG ask with citations → draft article from an answer thread (HITL publish).

Source: [`.project/portfolio/portfolio-briefs-batch-2.md`](../../portfolio/portfolio-briefs-batch-2.md) — §16 KnowledgeOS.

## Depends on

- Ticket **71** / **121** (tenancy)
- Ticket **79** (vector-store) — preferred
- Tickets **85** / **108** (AI)
- Files (**110**+)
- Ticket **74** (HITL)
- Ticket **72** — preferred for public help-center subset (V1 OK)
- Epic **154** — `knowledgeos.*` permissions
- Batch 2 start order: **2nd** (unlocks patterns for LearnOS / PMAP-like retrieval)

## Delivery type

Knowledge product: multi-org; spaces/articles org-scoped.

## Done when

- [ ] `examples/knowledgeos` + `knowledge` extension + `services/kms-rag` (or equivalent)
- [ ] Ingest markdown/PDF → chunk/embed → ask UI with citations
- [ ] Draft article from Q&A → HITL publish to library
- [ ] Seed: 8 synthetic runbooks; demo question (“reset VPN”) cited
- [ ] README: retrieval quality notes + deploy notes

## Notes

- Spaces ACL, stale verification, Slack ask are V1+. Related to TrustDesk retrieval but internal KMS-focused.
- Do not start until the user explicitly asks to build.
