/**
 * AI usage attribution (ticket 109) + gate hooks (ticket 125 foundation).
 */

import { appendEntry } from '@agentos/core/api/audit';
import type { EnvMap } from '@agentos/core/api/http';

import type { AiModelSource } from './ai-integration';

export const AI_USAGE_AUDIT_ACTION = 'ai.usage';

export type AiOperation = 'generate-text' | 'generate-image' | 'embed' | 'chat';

/** One AI call, attributed to whoever pays for it (`org` key vs `platform`). */
export type AiUsageEvent = {
  orgId: string | null;
  source: AiModelSource;
  provider: string;
  model: string;
  operation: AiOperation;
  inputTokens?: number;
  outputTokens?: number;
};

export type AiUsageRecorder = (event: AiUsageEvent) => void | Promise<void>;

/** Pre-call gate input (after BYOK/platform resolve). */
export type AiUsageGateInput = {
  orgId: string;
  source: AiModelSource;
  operation: AiOperation;
};

/**
 * Stable error shape for ticket 125. Default gate always allows until plans
 * (124) wire real limits.
 */
export type AiUsageGateResult =
  | { ok: true }
  | {
      ok: false;
      error: 'usage_limit_reached';
      message: string;
      meter?: string;
      limit?: number;
      used?: number;
    };

export type AiUsageGate = (
  input: AiUsageGateInput,
) => Promise<AiUsageGateResult>;

/** Default: allow every call (enforcement waits for ticket 124 plans). */
export function allowAllUsageGate(): AiUsageGate {
  return async () => ({ ok: true });
}

export const USAGE_LIMIT_REACHED_MESSAGE =
  'Platform AI usage limit reached for this period. Add an org AI key (BYOK) or upgrade the plan.';

/** Token counts from AI SDK usage objects (language `{input,output}Tokens`, embed `{tokens}`). */
export function usageTokens(
  usage: unknown,
): Pick<AiUsageEvent, 'inputTokens' | 'outputTokens'> {
  if (!usage || typeof usage !== 'object') return {};
  const u = usage as Record<string, unknown>;
  const out: Pick<AiUsageEvent, 'inputTokens' | 'outputTokens'> = {};
  const input = typeof u.inputTokens === 'number' ? u.inputTokens : u.tokens;
  if (typeof input === 'number') out.inputTokens = input;
  if (typeof u.outputTokens === 'number') out.outputTokens = u.outputTokens;
  return out;
}

/** Run several recorders; each is isolated (one failure does not skip others). */
export function composeUsageRecorders(
  ...recorders: AiUsageRecorder[]
): AiUsageRecorder {
  return async (event) => {
    await Promise.allSettled(
      recorders.map((record) => Promise.resolve(record(event))),
    );
  };
}

/**
 * Default recorder: one `ai.usage` audit entry per real-provider call in the
 * org's log. Mock calls and requests without an org are not recorded.
 */
export function createAuditUsageRecorder(env?: EnvMap): AiUsageRecorder {
  return async (event) => {
    if (!event.orgId || event.provider === 'mock') return;
    const { orgId, operation, ...meta } = event;
    try {
      await appendEntry(
        { action: AI_USAGE_AUDIT_ACTION, resource: operation, meta },
        env,
        { orgId },
      );
    } catch {
      // usage attribution must never fail the AI call
    }
  };
}
