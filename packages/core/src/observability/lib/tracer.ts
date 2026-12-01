/**
 * Lightweight request/AI spans (ticket 175).
 */

import {
  exportSpans,
  spanAttributes,
  type OtlpSpan,
  type OtlpExporterOptions,
} from './otlp-exporter';
import {
  childContext,
  formatTraceparent,
  resolveTraceContext,
  TRACE_ID_HEADER,
  TRACEPARENT_HEADER,
  type TraceContext,
} from './trace-context';

export type SpanStatus = 'ok' | 'error';

export type ActiveSpan = {
  context: TraceContext;
  parentSpanId?: string;
  name: string;
  startNs: bigint;
  attributes: Record<string, string | number | boolean | undefined>;
};

function nowUnixNano(): bigint {
  // Bun/Node: high-res when available
  if (
    typeof process !== 'undefined' &&
    typeof process.hrtime?.bigint === 'function'
  ) {
    // Convert hrtime (monotonic) is wrong for Unix nano — use Date for wall clock.
  }
  return BigInt(Date.now()) * 1_000_000n;
}

export type Tracer = {
  /** Active root/request context for this invocation. */
  context: TraceContext;
  /** Start a child span (same trace). */
  startSpan: (
    name: string,
    attributes?: Record<string, string | number | boolean | undefined>,
  ) => ActiveSpan;
  /** End span and queue for export. */
  endSpan: (
    span: ActiveSpan,
    status?: SpanStatus,
    errorMessage?: string,
  ) => void;
  /** Run `fn` inside a span; ends on settle. */
  withSpan: <T>(
    name: string,
    attributes:
      Record<string, string | number | boolean | undefined> | undefined,
    fn: () => Promise<T>,
  ) => Promise<T>;
  /** Headers to forward to peers (includes traceparent). */
  outboundHeaders: () => Headers;
  /** Flush queued spans (best-effort). */
  flush: () => Promise<void>;
};

export type CreateTracerOptions = OtlpExporterOptions & {
  request: Request;
  /** Extra resource/request attributes on the root span. */
  attributes?: Record<string, string | number | boolean | undefined>;
  env?: Record<string, string | undefined>;
};

/**
 * Create a per-request tracer. Always safe when OTEL is unset (spans are no-ops for export).
 */
export function createTracer(options: CreateTracerOptions): Tracer {
  const env = options.env ?? Bun.env;
  const { context } = resolveTraceContext(options.request);
  const pending: OtlpSpan[] = [];
  const exporterOpts: OtlpExporterOptions = {
    endpoint: options.endpoint,
    serviceName: options.serviceName,
    fetchImpl: options.fetchImpl,
  };

  const startSpan: Tracer['startSpan'] = (name, attributes = {}) => {
    const child = childContext(context);
    return {
      context: child,
      parentSpanId: context.spanId,
      name,
      startNs: nowUnixNano(),
      attributes: { ...attributes },
    };
  };

  const endSpan: Tracer['endSpan'] = (span, status = 'ok', errorMessage) => {
    const endNs = nowUnixNano();
    pending.push({
      traceId: span.context.traceId,
      spanId: span.context.spanId,
      parentSpanId: span.parentSpanId,
      name: span.name,
      kind: 1, // INTERNAL
      startTimeUnixNano: span.startNs.toString(),
      endTimeUnixNano: endNs.toString(),
      attributes: spanAttributes(span.attributes),
      status:
        status === 'error'
          ? { code: 2, message: errorMessage ?? 'error' }
          : { code: 1 },
    });
  };

  const flush = async () => {
    if (pending.length === 0) return;
    const batch = pending.splice(0, pending.length);
    await exportSpans(batch, exporterOpts, env);
  };

  return {
    context,
    startSpan,
    endSpan,
    async withSpan(name, attributes, fn) {
      const span = startSpan(name, attributes);
      try {
        const result = await fn();
        endSpan(span, 'ok');
        return result;
      } catch (error) {
        endSpan(
          span,
          'error',
          error instanceof Error ? error.message : String(error),
        );
        throw error;
      } finally {
        void flush();
      }
    },
    outboundHeaders() {
      const headers = new Headers();
      headers.set(TRACEPARENT_HEADER, formatTraceparent(context));
      headers.set(TRACE_ID_HEADER, context.traceId);
      return headers;
    },
    flush,
  };
}

/** Ensure request has a traceparent (mutates a copy of headers for upstream). */
export function ensureTraceparentHeaders(request: Request): {
  headers: Headers;
  context: TraceContext;
} {
  const { context, created } = resolveTraceContext(request);
  const headers = new Headers(request.headers);
  if (created || !headers.get(TRACEPARENT_HEADER)) {
    headers.set(TRACEPARENT_HEADER, formatTraceparent(context));
  }
  headers.set(TRACE_ID_HEADER, context.traceId);
  return { headers, context };
}

export function applyTraceResponseHeaders(
  headers: Headers,
  context: TraceContext,
): void {
  headers.set(TRACE_ID_HEADER, context.traceId);
  headers.set(TRACEPARENT_HEADER, formatTraceparent(context));
}
