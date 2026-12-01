/**
 * AI eval / run log helper (ticket 175).
 * Persists via audit `ai.eval` — separate from usage meters (125).
 */

import { appendEntry, type AuditCallInit } from '@agentos/core/api/audit';
import type { EnvMap } from '@agentos/core/api/http';

export const AI_EVAL_AUDIT_ACTION = 'ai.eval';

export type AiEvalInput = {
  /** Stable prompt / template id (product-defined). */
  promptId?: string;
  /** Prompt or policy version string. */
  promptVersion?: string;
  model?: string;
  provider?: string;
  operation?: string;
  inputTokens?: number;
  outputTokens?: number;
  /** Wall latency in milliseconds. */
  latencyMs?: number;
  /** Pass / fail / score outcome. */
  outcome?: string;
  score?: number;
  /** Optional free-form notes / error. */
  detail?: string;
  traceId?: string;
  meta?: Record<string, unknown>;
};

/**
 * Append an AI eval / run log entry for the org. Best-effort — never throws.
 */
export async function appendAiEval(
  input: AiEvalInput,
  env?: EnvMap,
  init?: AuditCallInit,
): Promise<{ ok: true; id?: string } | { ok: false }> {
  try {
    const { meta: extra, ...fields } = input;
    const entry = await appendEntry(
      {
        action: AI_EVAL_AUDIT_ACTION,
        resource: fields.promptId ?? fields.operation ?? 'ai',
        meta: {
          ...fields,
          ...(extra ?? {}),
        },
      },
      env,
      init,
    );
    return { ok: true, id: entry.id };
  } catch {
    return { ok: false };
  }
}
