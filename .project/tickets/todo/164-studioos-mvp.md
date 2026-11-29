# 164 — StudioOS MVP (`examples/studioos`)

**Status:** todo

## Goal

Ship **StudioOS**, an AI content generator + CMS MVP: prompt → generate image → HITL approve → media library with metadata.

Source: [`.project/portfolio/portfolio-briefs-batch-2.md`](../../portfolio/portfolio-briefs-batch-2.md) — §8 StudioOS.

## Depends on

- Ticket **71** / **121** (tenancy)
- Tickets **85** / **108** / **109** (AI multimodal + providers/BYOK)
- Files mounts (**110**+) for asset storage
- Ticket **74** (HITL/events) — preferred
- Ticket **80** / **140** — preferred if generation is long-running
- Epic **154** — `studioos.*` permissions
- Batch 2 start order: **7th** (after router/KMS/CRM patterns)

## Delivery type

Vertical-ish content ops product: multi-org; each brand/company is an org.

## Done when

- [ ] `examples/studioos` + `media-studio` (generation) + `cms` library UI
- [ ] Image generate path (platform or BYOK) with job/status
- [ ] HITL approve → asset stored via `files` + db-store metadata
- [ ] Seed: brand notes + sample prompts; library shows approved assets
- [ ] README + deploy notes

## Notes

- Audio TTS / short video are V1; do not block MVP on video pipelines.
- Do not start until the user explicitly asks to build.
