/**
 * Static model list prices for platform AI spend metering (ticket 178).
 * Prices are USD per 1M tokens (input / output). Unknown models use DEFAULT.
 */

export type ModelTokenRates = {
  /** USD per 1M input tokens */
  inputPerMillion: number;
  /** USD per 1M output tokens */
  outputPerMillion: number;
};

/** Conservative default when provider/model is unknown (~frontier mid-tier). */
export const DEFAULT_MODEL_RATES: ModelTokenRates = {
  inputPerMillion: 3,
  outputPerMillion: 15,
};

/**
 * Flat image / embed unit cost in USD when no token counts are available.
 * Converted to cents via {@link usageSpendCents}.
 */
export const UNIT_CALL_USD = 0.01;

const RATES: Record<string, ModelTokenRates> = {
  'openai:gpt-4o': { inputPerMillion: 2.5, outputPerMillion: 10 },
  'openai:gpt-4o-mini': { inputPerMillion: 0.15, outputPerMillion: 0.6 },
  'openai:gpt-4.1': { inputPerMillion: 2, outputPerMillion: 8 },
  'openai:gpt-4.1-mini': { inputPerMillion: 0.4, outputPerMillion: 1.6 },
  'openai:o4-mini': { inputPerMillion: 1.1, outputPerMillion: 4.4 },
  'anthropic:claude-sonnet-4': { inputPerMillion: 3, outputPerMillion: 15 },
  'anthropic:claude-sonnet-4-20250514': {
    inputPerMillion: 3,
    outputPerMillion: 15,
  },
  'anthropic:claude-3-5-sonnet-latest': {
    inputPerMillion: 3,
    outputPerMillion: 15,
  },
  'anthropic:claude-3-5-haiku-latest': {
    inputPerMillion: 0.8,
    outputPerMillion: 4,
  },
  'google:gemini-2.0-flash': { inputPerMillion: 0.1, outputPerMillion: 0.4 },
  'google:gemini-2.5-pro': { inputPerMillion: 1.25, outputPerMillion: 10 },
  'mock:mock': { inputPerMillion: 0, outputPerMillion: 0 },
};

function normalizeKey(provider: string, model: string): string {
  return `${provider.trim().toLowerCase()}:${model.trim().toLowerCase()}`;
}

/** Resolve list rates for a provider+model; falls back to DEFAULT. */
export function resolveModelRates(
  provider: string,
  model: string,
): ModelTokenRates {
  const exact = RATES[normalizeKey(provider, model)];
  if (exact) return exact;
  const providerPrefix = `${provider.trim().toLowerCase()}:`;
  const modelLower = model.toLowerCase();
  for (const [key, rates] of Object.entries(RATES)) {
    if (!key.startsWith(providerPrefix)) continue;
    const suffix = key.slice(providerPrefix.length);
    if (modelLower.includes(suffix)) return rates;
  }
  return DEFAULT_MODEL_RATES;
}

/**
 * Convert token usage to integer USD cents, rounding **up**.
 * Image/embed with no tokens → {@link UNIT_CALL_USD} (1 cent minimum when > 0).
 */
export function usageSpendCents(input: {
  provider: string;
  model: string;
  operation: string;
  inputTokens?: number;
  outputTokens?: number;
}): number {
  const inputTok = input.inputTokens ?? 0;
  const outputTok = input.outputTokens ?? 0;
  if (inputTok + outputTok <= 0) {
    if (input.operation === 'generate-image' || input.operation === 'embed') {
      return Math.max(1, Math.ceil(UNIT_CALL_USD * 100));
    }
    return 0;
  }
  const rates = resolveModelRates(input.provider, input.model);
  const usd =
    (inputTok * rates.inputPerMillion) / 1_000_000 +
    (outputTok * rates.outputPerMillion) / 1_000_000;
  if (usd <= 0) return 0;
  return Math.max(1, Math.ceil(usd * 100));
}
