# Usage metering and billing hooks

Tickets **124** (plans) and **125** (meters + limits) give deployment owners a
plan-scoped ceiling on **platform-key** usage without embedding Stripe (or any
payment provider) in core.

## What is metered

| Meter                     | When counted                              | Limited by plan field     |
| ------------------------- | ----------------------------------------- | ------------------------- |
| `ai.platform.spend_cents` | Platform AI $ at model list rates         | `aiSpendCentsPerMonth`    |
| `ai.platform.tokens`      | Platform AI token count (observability)   | — (gated via spend cents) |
| `ai.org.spend_cents`      | Org BYOK AI $ (visible only)              | —                         |
| `ai.org.tokens`           | Org BYOK AI tokens (visible only)         | —                         |
| `email.platform`          | Platform email sends                      | `emailPerMonth`           |
| `email.org`               | Org BYOK email                            | —                         |
| `sms.platform`            | Platform SMS                              | `smsPerMonth`             |
| `sms.org`                 | Org BYOK SMS                              | —                         |
| `storage.platform.bytes`  | Bytes written to the platform files mount | `storageBytes` (124)      |

Counters live in the tenant collection `usage_counters` (UTC month `YYYY-MM`).

`tenancy.orgs: 'single'` keeps metering for visibility but **does not enforce**
AI / email / SMS / storage plan limits by default.

## Gate errors

Platform over-limit responses use:

```json
{
  "error": "usage_limit_reached",
  "message": "…",
  "meter": "ai.platform.spend_cents",
  "limit": 2000,
  "used": 2000
}
```

Storage still uses `storage_limit_reached` (ticket 124) with the same shape.
Feature enablement uses `feature_not_in_plan`. Soft AI warnings fire once per
period near 80% via in-app `notifications` (`usage.soft_limit` style message).

## HTTP surfaces

- Org admin: `GET /api/ext/ai/usage` — current period + plan AI limit
- Operator: `GET /api/ext/ai/usage/all` — all orgs with plan assignments
- Operator CSV: `GET /api/ext/ai/usage/export`
- Plans CRUD / assignment: `/api/ext/plans/*`

## Events (billing hooks)

Publish via the events builtin (no Stripe in core):

| Event                 | When                                               |
| --------------------- | -------------------------------------------------- |
| `usage.limit_reached` | Platform gate blocks a call                        |
| `usage.period_closed` | Emit from a scheduled job / cron at month rollover |

Subscribe with `@agentos/core/api/events` and push metered quantities into your
billing provider. Export CSV or poll `/usage/all` if you prefer batch settlement.

## BYOK continues

Org-owned AI / email / SMS providers (`source: 'org'`) are recorded on `*.org`
meters and are **never** blocked by platform plan limits. Storage limits apply
only to the **platform** files mount — org mounts are uncapped here.
