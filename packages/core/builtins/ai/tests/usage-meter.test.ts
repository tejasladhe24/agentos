import { describe, expect, test } from 'bun:test';

import { createAiModels } from '../api/lib/create-model';
import { AI_SOURCE_HEADER, handleAiRequest } from '../api/lib/handle-request';
import {
  USAGE_LIMIT_REACHED_MESSAGE,
  composeUsageRecorders,
  type AiUsageEvent,
  type AiUsageGate,
} from '../api/lib/usage-attribution';
import {
  METER_AI_ORG_SPEND_CENTS,
  METER_AI_ORG_TOKENS,
  METER_AI_PLATFORM_SPEND_CENTS,
  METER_AI_PLATFORM_TOKENS,
} from '../api/lib/constants';
import {
  createMemoryUsageCountersStore,
  createMeterUsageRecorder,
  getOrgUsage,
  meterForSource,
  usageCounterDocId,
  usagePeriodUtc,
  usageUnits,
} from '../api/lib/usage-meter';

describe('usageUnits / meter helpers', () => {
  test('sums tokens; image and embed default to 1', () => {
    expect(
      usageUnits({
        orgId: 'o',
        source: 'platform',
        provider: 'openai',
        model: 'm',
        operation: 'generate-text',
        inputTokens: 3,
        outputTokens: 7,
      }),
    ).toBe(10);
    expect(
      usageUnits({
        orgId: 'o',
        source: 'platform',
        provider: 'openai',
        model: 'm',
        operation: 'generate-image',
      }),
    ).toBe(1);
    expect(
      usageUnits({
        orgId: 'o',
        source: 'org',
        provider: 'openai',
        model: 'm',
        operation: 'embed',
      }),
    ).toBe(1);
    expect(meterForSource('org')).toBe(METER_AI_ORG_TOKENS);
    expect(meterForSource('platform')).toBe(METER_AI_PLATFORM_TOKENS);
    expect(usageCounterDocId('2026-11', METER_AI_PLATFORM_TOKENS)).toBe(
      `2026-11::${METER_AI_PLATFORM_TOKENS}`,
    );
  });
});

describe('createMeterUsageRecorder + memory store', () => {
  test('platform and BYOK meters increment separately; mock skipped', async () => {
    const store = createMemoryUsageCountersStore();
    const period = '2026-11';
    const record = createMeterUsageRecorder(store, { period: () => period });

    await record({
      orgId: 'org-a',
      source: 'platform',
      provider: 'openai',
      model: 'gpt',
      operation: 'generate-text',
      inputTokens: 5,
      outputTokens: 5,
    });
    await record({
      orgId: 'org-a',
      source: 'org',
      provider: 'openai',
      model: 'gpt-org',
      operation: 'chat',
      inputTokens: 2,
      outputTokens: 3,
    });
    await record({
      orgId: 'org-a',
      source: 'platform',
      provider: 'mock',
      model: 'mock',
      operation: 'generate-text',
      inputTokens: 100,
      outputTokens: 100,
    });

    const rows = await getOrgUsage(store, 'org-a', period);
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          meter: METER_AI_ORG_TOKENS,
          value: 5,
          period,
        }),
        expect.objectContaining({
          meter: METER_AI_ORG_SPEND_CENTS,
          period,
        }),
        expect.objectContaining({
          meter: METER_AI_PLATFORM_TOKENS,
          value: 10,
          period,
        }),
        expect.objectContaining({
          meter: METER_AI_PLATFORM_SPEND_CENTS,
          period,
        }),
      ]),
    );
  });

  test('composeUsageRecorders runs every recorder', async () => {
    const seen: AiUsageEvent[] = [];
    const store = createMemoryUsageCountersStore();
    const period = usagePeriodUtc();
    const record = composeUsageRecorders(
      createMeterUsageRecorder(store, { period: () => period }),
      (event) => {
        seen.push(event);
      },
    );
    const event: AiUsageEvent = {
      orgId: 'org-b',
      source: 'platform',
      provider: 'openai',
      model: 'm',
      operation: 'embed',
      inputTokens: 4,
    };
    await record(event);
    expect(seen).toEqual([event]);
    const rows = await getOrgUsage(store, 'org-b', period);
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          meter: METER_AI_PLATFORM_TOKENS,
          value: 4,
        }),
        expect.objectContaining({
          meter: METER_AI_PLATFORM_SPEND_CENTS,
        }),
      ]),
    );
  });
});

describe('AI usage gate (ticket 125 foundation)', () => {
  const models = createAiModels();
  const gatewayUrl = 'http://127.0.0.1:5173';

  test('platform gate can block with usage_limit_reached; BYOK skips gate', async () => {
    const gate: AiUsageGate = async ({ source }) => {
      if (source !== 'platform') return { ok: true };
      return {
        ok: false,
        error: 'usage_limit_reached',
        message: USAGE_LIMIT_REACHED_MESSAGE,
        meter: METER_AI_PLATFORM_TOKENS,
        limit: 1000,
        used: 1000,
      };
    };

    const blocked = await handleAiRequest(
      {
        models,
        gatewayUrl,
        resolveModels: async () => ({
          models,
          source: 'platform',
          orgId: 'org-a',
        }),
        checkUsage: gate,
      },
      new Request('http://127.0.0.1:6113/generate-text', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt: 'hello' }),
      }),
    );
    expect(blocked.status).toBe(403);
    expect(blocked.headers.get(AI_SOURCE_HEADER)).toBe('platform');
    expect(await blocked.json()).toEqual({
      error: 'usage_limit_reached',
      message: USAGE_LIMIT_REACHED_MESSAGE,
      meter: METER_AI_PLATFORM_TOKENS,
      limit: 1000,
      used: 1000,
    });

    const byok = await handleAiRequest(
      {
        models,
        gatewayUrl,
        resolveModels: async () => ({
          models,
          source: 'org',
          orgId: 'org-a',
        }),
        checkUsage: gate,
      },
      new Request('http://127.0.0.1:6113/generate-text', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt: 'hello' }),
      }),
    );
    expect(byok.status).toBe(200);
    expect(byok.headers.get(AI_SOURCE_HEADER)).toBe('org');
  });

  test('default allow gate never blocks platform calls', async () => {
    const store = createMemoryUsageCountersStore();
    const period = '2026-11';
    const events: AiUsageEvent[] = [];
    const res = await handleAiRequest(
      {
        models,
        gatewayUrl,
        resolveModels: async () => ({
          models: {
            ...models,
            provider: 'openai',
            mode: 'configured' as const,
          },
          source: 'platform',
          orgId: 'org-c',
        }),
        checkUsage: async () => ({ ok: true }),
        recordUsage: composeUsageRecorders(
          async (e) => {
            // Flatten mock nested usage into countable units for the meter.
            await createMeterUsageRecorder(store, { period: () => period })({
              ...e,
              inputTokens: e.inputTokens ?? 10,
              outputTokens: e.outputTokens ?? 20,
            });
          },
          (e) => {
            events.push(e);
          },
        ),
      },
      new Request('http://127.0.0.1:6113/generate-text', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt: 'meter me' }),
      }),
    );
    expect(res.status).toBe(200);
    await Bun.sleep(20);
    expect(events.length).toBe(1);
    expect(events[0]?.provider).toBe('openai');
    expect(await getOrgUsage(store, 'org-c', period)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          meter: METER_AI_PLATFORM_TOKENS,
          value: 30,
        }),
        expect.objectContaining({
          meter: METER_AI_PLATFORM_SPEND_CENTS,
        }),
      ]),
    );
  });
});
