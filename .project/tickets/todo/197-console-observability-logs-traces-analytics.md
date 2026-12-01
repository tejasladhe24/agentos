# 197 — Console observability (logs, traces, and analytics views)

**Status:** todo  
**Epic:** [179](./179-epic-agencyos-console-platform.md)  
**Phase:** 4  
**Depends on:** **182** (platform console shell), **188** (internal CF deploy service), **194** (project environments), **175** (OTEL traces — done), **125** (usage metering — done)

## Goal

Give clients a Vercel-style **Observability** surface inside the platform console for every project and environment: live and historical **logs** (build + runtime), a **traces** viewer backed by OTEL (**175**), and **analytics** (request traffic, error rates, latency, and platform usage/AI spend).

## Scope

1. **Logs (build + runtime)**
   - Structured log ingestion and query API scoped by `(clientId, projectId, environmentId, deploymentId)`.
   - Filters: time range, severity (`debug|info|warn|error`), source (`build|gateway|extension|service|workflow`), search text, and `traceId` correlation.
   - Console UI: Project → Logs with live tail (SSE/polling) and click-through to matching trace.
2. **Traces viewer (OTEL)**
   - Ingest/query spans exported from the gateway, builtins, extensions, services, and AI calls (**175** W3C `traceparent` / OTLP).
   - Console UI: Project → Traces — list traces (duration, status, root route, env/deploy) and waterfall span breakdown (including AI eval/run metadata when present).
   - Retention window gated by client plan tier; optional external OTLP drain preserved for enterprise/BYO collectors.
3. **Analytics (traffic + platform usage)**
   - Edge/gateway request metrics aggregated per project and environment: request count, status class (`2xx/4xx/5xx`), p50/p95 latency, top routes, and bandwidth.
   - Combine with existing platform metering (**125**, **178**): AI spend/tokens, storage/files usage, workflow runs, and sandbox compute.
   - Console UI: Project → Analytics with time-window selector (`1h`, `24h`, `7d`, `30d`) and environment filter.
4. **Access control & isolation**
   - Scoped to `client_admin` (own projects only) and `system_admin` (platform-wide). Never leaks cross-client telemetry.

## Out of scope

- Replacing full third-party APM suites (Datadog/Sentry/Grafana); OTLP export (**175**) remains the escape hatch.
- Custom user-defined SQL alerting engines (basic threshold alerts are a follow-up).

## Done when

- [ ] Console Project → Logs shows build and runtime logs filterable by env, deploy, severity, and `traceId`
- [ ] Console Project → Traces renders a trace list and span waterfall for a request across gateway → builtin/AI
- [ ] Console Project → Analytics displays request volume, error rate, p95 latency, and metered platform usage per env
- [ ] Cross-client isolation tests pass
- [ ] `bun run ci` green

## Verify

- Deploy a project → hit an extension endpoint that calls AI → open Console Logs, click `traceId` to inspect the span waterfall in Traces, and confirm the request + AI usage appear in Analytics
