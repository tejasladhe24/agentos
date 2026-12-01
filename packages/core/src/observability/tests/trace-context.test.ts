import { describe, expect, test } from 'bun:test';

import {
  childContext,
  formatTraceparent,
  parseTraceparent,
  resolveTraceContext,
} from '@agentos/core/observability';

describe('trace context', () => {
  test('parses valid traceparent', () => {
    const ctx = parseTraceparent(
      '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
    );
    expect(ctx?.traceId).toBe('4bf92f3577b34da6a3ce929d0e0e4736');
    expect(ctx?.spanId).toBe('00f067aa0ba902b7');
    expect(formatTraceparent(ctx!)).toBe(
      '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
    );
  });

  test('rejects invalid / all-zero ids', () => {
    expect(parseTraceparent('')).toBeNull();
    expect(parseTraceparent('not-a-header')).toBeNull();
    expect(
      parseTraceparent(
        '00-00000000000000000000000000000000-00f067aa0ba902b7-01',
      ),
    ).toBeNull();
  });

  test('resolve creates or reuses', () => {
    const created = resolveTraceContext(new Request('http://x'));
    expect(created.created).toBe(true);
    expect(created.context.traceId).toHaveLength(32);

    const header = formatTraceparent(created.context);
    const reused = resolveTraceContext(
      new Request('http://x', { headers: { traceparent: header } }),
    );
    expect(reused.created).toBe(false);
    expect(reused.context.traceId).toBe(created.context.traceId);
  });

  test('childContext keeps trace id', () => {
    const parent = resolveTraceContext(new Request('http://x')).context;
    const child = childContext(parent);
    expect(child.traceId).toBe(parent.traceId);
    expect(child.spanId).not.toBe(parent.spanId);
  });
});
