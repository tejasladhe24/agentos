/**
 * @agentos/core/api/ai — HTTP client for builtin `ai` (ticket 23 / 85 / 125).
 *
 * ModelRouter and other products must call this kit (or peer `/api/ext/ai/*`)
 * for every LLM hop — never open a second provider HTTP/SDK stack. Usage
 * metering and BYOK attribution live in the AI builtin.
 */

import { getJson, jsonFetch, resolveExtApiBase, type EnvMap } from './http';

/** Resolve builtin ai API base (`…/api/ext/ai` or test override). */
export function resolveAiApiBase(env: EnvMap = Bun.env): string {
  return resolveExtApiBase('ai', 'AGENT_OS_AI_API_BASE', env);
}

/** Matches builtin response header `X-AgentOS-AI-Source`. */
export const AI_SOURCE_HEADER = 'x-agentos-ai-source';

/** Peer / FDE header naming the active org (BYOK + metering). */
export const AI_ORG_ID_HEADER = 'x-agentos-org-id';

/** File/image input: files-builtin key or inline base64. */
export type AiFileInput = {
  mediaType: string;
  key?: string;
  base64?: string;
};

export type GenerateTextInput = {
  prompt?: string;
  message?: string;
  text?: string;
  temperature?: number;
  maxTokens?: number;
  /** JSON Schema for schema-constrained object output. */
  schema?: Record<string, unknown>;
  /** Multimodal attachments (PDF / images). */
  files?: AiFileInput[];
};

export type GenerateTextResult = {
  text?: string;
  object?: unknown;
};

export type GenerateImageResult = {
  stub: boolean;
  mediaType: string;
  base64: string | null;
};

export type EmbedInput = { value?: string; text?: string };

export type EmbedResult = { embedding: number[]; stub: boolean };

export type ChatInput = {
  prompt?: string;
  message?: string;
  text?: string;
  registry?: unknown;
};

export type ChatResult = { text: string; toolNames?: string[] };

export type AiHealth = { ok: true; mode: string };

/**
 * Optional call context for service / extension peers (e.g. ModelRouter).
 * Prefer forwarding the inbound session cookie when available; set `orgId`
 * for trusted peer calls without a browser cookie.
 */
export type AiCallInit = {
  orgId?: string;
  headers?: HeadersInit;
};

function aiHeaders(init?: AiCallInit): Headers {
  const headers = new Headers(init?.headers);
  if (init?.orgId) headers.set(AI_ORG_ID_HEADER, init.orgId);
  return headers;
}

export async function health(env?: EnvMap): Promise<AiHealth> {
  const base = resolveAiApiBase(env ?? Bun.env);
  return getJson<AiHealth>(`${base}/health`, 'ai health');
}

export async function generateText(
  input: GenerateTextInput,
  env?: EnvMap,
  init?: AiCallInit,
): Promise<GenerateTextResult> {
  const base = resolveAiApiBase(env ?? Bun.env);
  return jsonFetch<GenerateTextResult>(
    `${base}/generate-text`,
    { method: 'POST', body: input ?? {}, headers: aiHeaders(init) },
    'ai generate-text',
  );
}

export async function generateImage(
  input: GenerateTextInput,
  env?: EnvMap,
  init?: AiCallInit,
): Promise<GenerateImageResult> {
  const base = resolveAiApiBase(env ?? Bun.env);
  return jsonFetch<GenerateImageResult>(
    `${base}/generate-image`,
    { method: 'POST', body: input ?? {}, headers: aiHeaders(init) },
    'ai generate-image',
  );
}

export async function embed(
  input: EmbedInput,
  env?: EnvMap,
  init?: AiCallInit,
): Promise<EmbedResult> {
  const base = resolveAiApiBase(env ?? Bun.env);
  return jsonFetch<EmbedResult>(
    `${base}/embed`,
    { method: 'POST', body: input ?? {}, headers: aiHeaders(init) },
    'ai embed',
  );
}

export async function chat(
  input: ChatInput,
  env?: EnvMap,
  init?: AiCallInit,
): Promise<ChatResult> {
  const base = resolveAiApiBase(env ?? Bun.env);
  return jsonFetch<ChatResult>(
    `${base}/chat`,
    { method: 'POST', body: input ?? {}, headers: aiHeaders(init) },
    'ai chat',
  );
}

export type OrgUsageSummary = {
  orgId: string;
  period: string;
  limitsDisabled: boolean;
  limit: number | null;
  platformTokens: number;
  orgTokens: number;
};

/** Current-period AI usage for the active org (org admin / operator). */
export async function getUsage(
  env?: EnvMap,
  init?: AiCallInit,
  period?: string,
): Promise<OrgUsageSummary> {
  const base = resolveAiApiBase(env ?? Bun.env);
  const qs = period ? `?period=${encodeURIComponent(period)}` : '';
  return jsonFetch<OrgUsageSummary>(
    `${base}/usage${qs}`,
    { method: 'GET', headers: aiHeaders(init) },
    'ai usage',
  );
}
