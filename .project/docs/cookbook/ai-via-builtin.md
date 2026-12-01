# Call AI only via the builtin

ModelRouter and every other product must use the **AI builtin** for LLM egress — never a second OpenAI/Anthropic/Gemini HTTP client or SDK in an extension.

## Why

- BYOK vs platform key resolution lives in the builtin (`X-AgentOS-AI-Source`).
- Durable usage counters + (later) plan limits (tickets **124** / **125**) only see traffic that hits `/api/ext/ai/*`.
- ADR [006](../adr/006-vercel-ai-sdk.md): Vercel AI SDK stays inside the platform.

## Bun / TypeScript

```ts
import { generateText, chat } from '@agentos/core/api/ai';

// Browser / session: gateway forwards the cookie; org comes from the session.
const { text } = await generateText({ prompt: 'Summarize…' });

// Trusted peer (extension API / ModelRouter hop) without a cookie:
await generateText(
  { prompt: '…' },
  Bun.env,
  { orgId: eventOrgId }, // sets X-AgentOS-Org-Id
);
```

Same pattern for `chat`, `embed`, `generateImage`. Under `agentos dev`, `AGENT_OS_AI_API_BASE` points at the AI peer (`http://127.0.0.1:6113`).

## ModelRouter (ticket 163)

- Alias → timeout → fallback chain belongs in the **extension**.
- Each hop calls `generateText` / `chat` on the builtin.
- OpenAI-compat `/v1/chat/completions` is a façade in the extension, not a new provider stack.
- Extension request logs for admin UX are fine; **platform metering of truth** stays in builtin `usage_counters`.

## Usage (tickets 124 / 125)

| Piece | Behavior                                                                                                                          |
| ----- | --------------------------------------------------------------------------------------------------------------------------------- |
| Audit | `ai.usage` entries (org Activity)                                                                                                 |
| Meter | Tenant `usage_counters` — `ai.platform.tokens` / `ai.org.tokens` per UTC month                                                    |
| Gate  | Plan `aiSpendCentsPerMonth` on platform calls (USD credit at model API rates) → `usage_limit_reached` (off when `orgs: 'single'`) |
| Views | `GET /api/ext/ai/usage`, operator `/usage/all` + `/usage/export`                                                                  |

BYOK (`source: org`) is recorded on `ai.org.tokens` and is **never** blocked by the platform usage gate.

See also [usage-billing-hooks.md](./usage-billing-hooks.md).
