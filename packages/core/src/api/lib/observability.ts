/**
 * @agentos/core/api/observability — trace helpers + AI eval log (ticket 175).
 */

export {
  AI_EVAL_AUDIT_ACTION,
  TRACE_ID_HEADER,
  TRACEPARENT_HEADER,
  appendAiEval,
  createTracer,
  formatTraceparent,
  isOtelEnabled,
  parseTraceparent,
  resolveTraceContext,
  type AiEvalInput,
  type TraceContext,
  type Tracer,
} from '@agentos/core/observability';
