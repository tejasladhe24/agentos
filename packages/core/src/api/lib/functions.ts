/**
 * @agentos/core/api/functions — durable function SDK (ticket 140).
 *
 * Handlers must be deterministic between steps. Side effects belong inside
 * `step.run`; forward `ctx.idempotencyKey` to hitl/events/store calls.
 */

import { encodeHex } from './hmac';
import {
  FUNCTIONS_HMAC_HEADER,
  FUNCTIONS_TS_HEADER,
  verifyFunctionsRequest,
} from './functions-hmac';
import type { App } from './types';

export type FunctionEvent = {
  id: string;
  topic: string;
  data: unknown;
  userId?: string;
  orgId?: string;
};

export type StepRunContext = {
  /** Deterministic `sha256(runId:stepKey)` for downstream Idempotency-Key. */
  idempotencyKey: string;
};

export type WaitForEventOptions = {
  event: string;
  match?: string;
  value?: unknown;
  /** Duration string (`7d`, `30m`) or ms. Default 7d. */
  timeout?: string | number;
};

export type StepTools = {
  run: <T>(
    stepKey: string,
    fn: (ctx: StepRunContext) => Promise<T> | T,
  ) => Promise<T>;
  waitForEvent: (
    stepKey: string,
    opts: WaitForEventOptions,
  ) => Promise<unknown>;
  sleep: (stepKey: string, duration: string | number) => Promise<void>;
  sendEvent: (
    stepKey: string,
    topic: string,
    payload?: unknown,
  ) => Promise<void>;
};

export type FunctionHandlerContext = {
  event: FunctionEvent;
  step: StepTools;
  memo: Record<string, unknown>;
  runId: string;
  fencingEpoch: number;
};

export type DefineFunctionOptions = {
  id: string;
  on: string | string[];
  match?: { path: string; value?: unknown };
  concurrency?: number;
  idempotencyKey?: string;
};

export type DefinedFunction = {
  options: DefineFunctionOptions;
  handler: (ctx: FunctionHandlerContext) => Promise<unknown>;
};

export type InvokeRequestBody = {
  runId: string;
  event: FunctionEvent;
  memo: Record<string, unknown>;
  fencingEpoch: number;
};

export type InvokeResult =
  | {
      status: 'step';
      stepKey: string;
      result: unknown;
      fencingEpoch: number;
    }
  | {
      status: 'waiting';
      stepKey: string;
      wait: {
        event: string;
        matchPath: string;
        matchValue: unknown;
        timeoutAt: string;
      };
      fencingEpoch: number;
    }
  | {
      status: 'sleep';
      stepKey: string;
      sleepUntil: string;
      fencingEpoch: number;
    }
  | {
      status: 'complete';
      result?: unknown;
      fencingEpoch: number;
    }
  | {
      status: 'error';
      error: string;
      fencingEpoch: number;
    };

class StepInterrupt {
  constructor(readonly result: InvokeResult) {}
}

const UNIT_MS: Record<string, number> = {
  ms: 1,
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

function parseDurationMs(
  input: string | number | undefined,
  fallbackMs = 7 * 86_400_000,
): number {
  if (typeof input === 'number' && Number.isFinite(input) && input >= 0) {
    return input;
  }
  if (typeof input !== 'string') return fallbackMs;
  const match = input.trim().match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)$/i);
  if (!match) return fallbackMs;
  const amount = Number(match[1]);
  const unit = match[2]!.toLowerCase();
  const factor = UNIT_MS[unit];
  if (!factor || !Number.isFinite(amount)) return fallbackMs;
  return Math.floor(amount * factor);
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return encodeHex(new Uint8Array(digest));
}

/** Declare a durable function (scanned from `functions/*.ts` default export). */
export function defineFunction(
  options: DefineFunctionOptions,
  handler: (ctx: FunctionHandlerContext) => Promise<unknown>,
): DefinedFunction {
  if (!options.id?.trim()) {
    throw new Error('defineFunction: id is required');
  }
  const on = Array.isArray(options.on) ? options.on : [options.on];
  if (on.length === 0 || on.some((t) => !t?.trim())) {
    throw new Error('defineFunction: on must list at least one topic');
  }
  return {
    options: { ...options, on, id: options.id.trim() },
    handler,
  };
}

export type ServeFunctionsOptions = {
  /** Shared HMAC secret (`AGENT_OS_FUNCTIONS_HMAC_SECRET`). */
  secret?: string;
  /** Optional publish used by `step.sendEvent`. */
  publish?: (topic: string, payload?: unknown) => Promise<void>;
  /** Clock override for tests. */
  now?: () => number;
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

/**
 * Execute one invoke against a defined function (memoized replay).
 * Used by `serveFunctions` and unit tests.
 */
export async function executeFunctionInvoke(
  def: DefinedFunction,
  body: InvokeRequestBody,
  opts: ServeFunctionsOptions = {},
): Promise<InvokeResult> {
  const memo = { ...body.memo };
  const now = opts.now ?? Date.now;

  const step: StepTools = {
    async run(stepKey, fn) {
      if (Object.prototype.hasOwnProperty.call(memo, stepKey)) {
        return memo[stepKey] as never;
      }
      const idempotencyKey = await sha256Hex(`${body.runId}:${stepKey}`);
      const result = await fn({ idempotencyKey });
      throw new StepInterrupt({
        status: 'step',
        stepKey,
        result,
        fencingEpoch: body.fencingEpoch,
      });
    },

    async waitForEvent(stepKey, waitOpts) {
      if (Object.prototype.hasOwnProperty.call(memo, stepKey)) {
        return memo[stepKey];
      }
      const timeoutMs = parseDurationMs(waitOpts.timeout);
      throw new StepInterrupt({
        status: 'waiting',
        stepKey,
        wait: {
          event: waitOpts.event,
          matchPath: waitOpts.match ?? '',
          matchValue: waitOpts.value,
          timeoutAt: new Date(now() + timeoutMs).toISOString(),
        },
        fencingEpoch: body.fencingEpoch,
      });
    },

    async sleep(stepKey, duration) {
      if (Object.prototype.hasOwnProperty.call(memo, stepKey)) {
        return;
      }
      const timeoutMs = parseDurationMs(duration, 0);
      throw new StepInterrupt({
        status: 'sleep',
        stepKey,
        sleepUntil: new Date(now() + timeoutMs).toISOString(),
        fencingEpoch: body.fencingEpoch,
      });
    },

    async sendEvent(stepKey, topic, payload) {
      await step.run(stepKey, async () => {
        if (opts.publish) {
          await opts.publish(topic, payload);
        }
        return { topic, payload: payload ?? null };
      });
    },
  };

  try {
    const result = await def.handler({
      event: body.event,
      step,
      memo,
      runId: body.runId,
      fencingEpoch: body.fencingEpoch,
    });
    return {
      status: 'complete',
      result,
      fencingEpoch: body.fencingEpoch,
    };
  } catch (error) {
    if (error instanceof StepInterrupt) return error.result;
    const message = error instanceof Error ? error.message : String(error);
    return {
      status: 'error',
      error: message,
      fencingEpoch: body.fencingEpoch,
    };
  }
}

/**
 * Mount `POST /_functions/:id` handlers that verify HMAC and run durable
 * replay. Prefer listing this prefix in `openApiPrefixes` so gateway session
 * gates do not block the scheduler (HMAC is the auth).
 */
export function serveFunctions(
  app: App,
  defs: DefinedFunction[],
  opts: ServeFunctionsOptions = {},
): void {
  const byId = new Map<string, DefinedFunction>();
  for (const def of defs) {
    if (byId.has(def.options.id)) {
      throw new Error(
        `serveFunctions: duplicate function id "${def.options.id}"`,
      );
    }
    byId.set(def.options.id, def);
  }

  const secret =
    opts.secret?.trim() || Bun.env.AGENT_OS_FUNCTIONS_HMAC_SECRET?.trim() || '';

  app.route('POST', '/_functions/:id', async (ctx) => {
    const id = ctx.params.id;
    const def = byId.get(id ?? '');
    if (!def) {
      return json({ error: 'function not found' }, 404);
    }

    const raw = await ctx.req.text();
    if (!secret) {
      return json({ error: 'functions HMAC secret not configured' }, 500);
    }
    const verified = await verifyFunctionsRequest(
      secret,
      raw,
      ctx.req.headers.get(FUNCTIONS_TS_HEADER),
      ctx.req.headers.get(FUNCTIONS_HMAC_HEADER),
      opts.now?.() ?? Date.now(),
    );
    if (!verified.ok) {
      return json({ error: 'unauthorized', reason: verified.reason }, 401);
    }

    let body: InvokeRequestBody;
    try {
      body = JSON.parse(raw) as InvokeRequestBody;
    } catch {
      return json({ error: 'invalid json' }, 400);
    }
    if (!body?.runId || !body.event || typeof body.fencingEpoch !== 'number') {
      return json({ error: 'invalid invoke body' }, 400);
    }

    const result = await executeFunctionInvoke(def, body, opts);
    return json(result);
  });
}

/** Registry-facing metadata from a defined function. */
export function functionRegistryEntry(
  def: DefinedFunction,
  extensionId: string,
  invokeUrl: string,
): Record<string, unknown> {
  return {
    id: def.options.id,
    extensionId,
    on: def.options.on,
    invokeUrl,
    ...(def.options.match ? { match: def.options.match } : {}),
    ...(def.options.concurrency !== undefined
      ? { concurrency: def.options.concurrency }
      : {}),
    ...(def.options.idempotencyKey
      ? { idempotencyKey: def.options.idempotencyKey }
      : {}),
  };
}
