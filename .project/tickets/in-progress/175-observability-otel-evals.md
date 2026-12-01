# 175 — Observability (OpenTelemetry) and AI eval logs

**Status:** in-progress

## Goal

Propagate **W3C `traceparent`** across Shell → gateway → builtins → AI (and peer services), export spans via **OTLP** when configured, and give products a small **AI eval / run log** helper for prompt version debugging — without embedding Datadog/Sentry in core.

## Depends on

- Ticket **97** (audit) — done (audit ≠ traces; keep separate)
- Tickets **109** / **125** (AI usage) — done (meters ≠ evals)
- Ticket **174** preferred first so search and observability land in order (this ticket may start after **174** merges)

## Scope

1. **Trace context** — generate or forward `traceparent` on gateway `/api/ext/*`; pass to upstream peers.
2. **Spans** — gateway request, at least AI `generate-text` / `chat` (latency, model, org, error).
3. **Export** — OTLP HTTP via `AGENT_OS_OTEL_*` env; **no-op / fail-open** when unset or collector down (never break auth/AI).
4. **AI eval helper** — append-only org log (db-store collection or audit action `ai.eval`) with prompt id/version, model, tokens, latency, outcome, optional score; `@agentos/core/api/observability` (or under `api/ai`).
5. **Docs** — how to point at a local collector; eval vs usage vs audit.

## Out of scope

- Full APM product UI
- Log warehouse / BYOK Datadog dashboards in core
- Auto-instrumenting every extension route

## Done when

- [x] End-to-end trace id visible on an AI call when OTEL configured
- [x] Boot and AI work with OTEL unset
- [x] Eval helper + docs + tests
- [x] `bun run ci`

## Verify

- With collector: one Shell/API → AI trace
- Without collector: no errors on generate-text
