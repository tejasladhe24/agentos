/**
 * W3C Trace Context helpers (ticket 175).
 * @see https://www.w3.org/TR/trace-context/
 */

export const TRACEPARENT_HEADER = 'traceparent';
export const TRACESTATE_HEADER = 'tracestate';

/** Response / peer header exposing the active trace id (hex). */
export const TRACE_ID_HEADER = 'x-agentos-trace-id';

export type TraceContext = {
  version: string;
  traceId: string;
  spanId: string;
  flags: string;
};

const TRACEPARENT_RE =
  /^([0-9a-f]{2})-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/i;

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function newTraceId(): string {
  return randomHex(16);
}

export function newSpanId(): string {
  return randomHex(8);
}

/** Parse `traceparent`; returns null if missing or invalid. */
export function parseTraceparent(
  value: string | null | undefined,
): TraceContext | null {
  if (!value) return null;
  const match = value.trim().match(TRACEPARENT_RE);
  if (!match) return null;
  const [, version, traceId, spanId, flags] = match;
  if (!version || !traceId || !spanId || !flags) return null;
  if (/^0+$/.test(traceId) || /^0+$/.test(spanId)) return null;
  return {
    version: version.toLowerCase(),
    traceId: traceId.toLowerCase(),
    spanId: spanId.toLowerCase(),
    flags: flags.toLowerCase(),
  };
}

export function formatTraceparent(ctx: TraceContext): string {
  return `${ctx.version}-${ctx.traceId}-${ctx.spanId}-${ctx.flags}`;
}

/**
 * Read inbound trace context or start a new root trace.
 * Child spans should call {@link childContext}.
 */
export function resolveTraceContext(request: Request): {
  context: TraceContext;
  created: boolean;
} {
  const existing = parseTraceparent(request.headers.get(TRACEPARENT_HEADER));
  if (existing) return { context: existing, created: false };
  return {
    context: {
      version: '00',
      traceId: newTraceId(),
      spanId: newSpanId(),
      flags: '01',
    },
    created: true,
  };
}

/** New span under the same trace (parent = current span id). */
export function childContext(parent: TraceContext): TraceContext {
  return {
    version: parent.version,
    traceId: parent.traceId,
    spanId: newSpanId(),
    flags: parent.flags,
  };
}
