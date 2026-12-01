export {
  AI_EVAL_AUDIT_ACTION,
  appendAiEval,
  type AiEvalInput,
} from './lib/eval-log';
export {
  exportSpans,
  isOtelEnabled,
  spanAttributes,
  type OtlpAttribute,
  type OtlpSpan,
} from './lib/otlp-exporter';
export {
  applyTraceResponseHeaders,
  createTracer,
  ensureTraceparentHeaders,
  type ActiveSpan,
  type CreateTracerOptions,
  type SpanStatus,
  type Tracer,
} from './lib/tracer';
export {
  TRACE_ID_HEADER,
  TRACEPARENT_HEADER,
  TRACESTATE_HEADER,
  childContext,
  formatTraceparent,
  newSpanId,
  newTraceId,
  parseTraceparent,
  resolveTraceContext,
  type TraceContext,
} from './lib/trace-context';
