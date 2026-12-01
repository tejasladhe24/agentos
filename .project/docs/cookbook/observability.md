# Observability (traces + AI evals)

Ticket **175**. Traces are optional and **fail-open** — unset OTEL never breaks auth or AI.

## Enable OTLP export

```bash
# Collector OTLP/HTTP JSON receiver (default port 4318)
export AGENT_OS_OTEL_ENDPOINT=http://127.0.0.1:4318
# optional:
# export AGENT_OS_OTEL_SERVICE_NAME=agentos
# export AGENT_OS_OTEL_DISABLED=true   # force off
```

The gateway ensures a W3C `traceparent` on `/api/ext/*` upstream calls and returns `x-agentos-trace-id`. The AI builtin records `ai.<operation>` spans (latency / errors) and flushes best-effort to `{AGENT_OS_OTEL_ENDPOINT}/v1/traces`.

## AI eval / run log

Separate from usage meters (**125**) and the Activity audit stream’s “who did what” — evals are for prompt/version quality debugging:

```ts
import { appendAiEval } from '@agentos/core/api/observability';

await appendAiEval(
  {
    promptId: 'trustdesk.draft_v2',
    promptVersion: '2026-12-01',
    model: 'gpt-4.1-mini',
    outcome: 'pass',
    score: 0.92,
    latencyMs: 840,
    traceId, // from x-agentos-trace-id when available
  },
  Bun.env,
  { orgId },
);
```

Persists as audit action `ai.eval` (org Activity). Best-effort — never throws.

## vs audit vs usage

| Surface        | Purpose                                   |
| -------------- | ----------------------------------------- |
| Traces / OTEL  | How a request ran (latency, errors, hops) |
| `ai.eval`      | Prompt/version quality & experiment notes |
| Usage meters   | Billing / plan limits (`usage_counters`)  |
| Audit Activity | Who did what (compliance / org timeline)  |
