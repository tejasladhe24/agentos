import { describe, expect, test } from 'bun:test';

import {
  DEFAULT_MODEL_RATES,
  resolveModelRates,
  usageSpendCents,
} from '../api/lib/model-pricing';

describe('model pricing (ticket 178)', () => {
  test('resolves known openai model', () => {
    const rates = resolveModelRates('openai', 'gpt-4o-mini');
    expect(rates.inputPerMillion).toBe(0.15);
    expect(rates.outputPerMillion).toBe(0.6);
  });

  test('unknown model uses default', () => {
    expect(resolveModelRates('acme', 'mystery')).toEqual(DEFAULT_MODEL_RATES);
  });

  test('rounds spend up to cents', () => {
    // 1000 input @ $3/1M = $0.003 → 1 cent
    expect(
      usageSpendCents({
        provider: 'anthropic',
        model: 'claude-sonnet-4',
        operation: 'generate-text',
        inputTokens: 1000,
        outputTokens: 0,
      }),
    ).toBe(1);
  });

  test('larger usage yields multiple cents', () => {
    // 1M input @ $3 + 1M output @ $15 = $18 → 1800 cents
    expect(
      usageSpendCents({
        provider: 'anthropic',
        model: 'claude-sonnet-4',
        operation: 'chat',
        inputTokens: 1_000_000,
        outputTokens: 1_000_000,
      }),
    ).toBe(1800);
  });

  test('image without tokens costs unit cents', () => {
    expect(
      usageSpendCents({
        provider: 'openai',
        model: 'gpt-4o',
        operation: 'generate-image',
      }),
    ).toBe(1);
  });

  test('mock zero rates → 0 cents for tokens', () => {
    expect(
      usageSpendCents({
        provider: 'mock',
        model: 'mock',
        operation: 'generate-text',
        inputTokens: 1000,
        outputTokens: 1000,
      }),
    ).toBe(0);
  });
});
