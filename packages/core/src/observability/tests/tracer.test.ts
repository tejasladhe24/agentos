import { describe, expect, test } from 'bun:test';

import {
  createTracer,
  isOtelEnabled,
  TRACE_ID_HEADER,
} from '@agentos/core/observability';

describe('createTracer', () => {
  test('withSpan exports when endpoint set; fail-open on bad collector', async () => {
    expect(isOtelEnabled({})).toBe(false);
    expect(
      isOtelEnabled({ AGENT_OS_OTEL_ENDPOINT: 'http://127.0.0.1:9' }),
    ).toBe(true);

    let posted = 0;
    const fetchImpl = async () => {
      posted += 1;
      throw new Error('collector down');
    };

    const tracer = createTracer({
      request: new Request('http://x'),
      fetchImpl,
      endpoint: 'http://collector.test',
      env: { AGENT_OS_OTEL_ENDPOINT: 'http://collector.test' },
    });

    const value = await tracer.withSpan(
      'ai.generate-text',
      { model: 'm' },
      async () => 42,
    );
    expect(value).toBe(42);
    expect(posted).toBe(1);
    expect(tracer.outboundHeaders().get(TRACE_ID_HEADER)).toHaveLength(32);
  });

  test('no export when OTEL unset', async () => {
    let posted = 0;
    const fetchImpl = async () => {
      posted += 1;
      return new Response(null, { status: 200 });
    };

    const tracer = createTracer({
      request: new Request('http://x'),
      fetchImpl,
      env: {},
    });
    await tracer.withSpan('ai.chat', undefined, async () => 'ok');
    await tracer.flush();
    expect(posted).toBe(0);
  });
});
