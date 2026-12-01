/**
 * Minimal OTLP/HTTP JSON trace exporter (ticket 175).
 * Fail-open: never throws to callers.
 */

export type OtlpAttribute =
  | { key: string; value: { stringValue: string } }
  | { key: string; value: { intValue: string } }
  | { key: string; value: { boolValue: boolean } }
  | { key: string; value: { doubleValue: number } };

export type OtlpSpan = {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind: number;
  startTimeUnixNano: string;
  endTimeUnixNano: string;
  attributes?: OtlpAttribute[];
  status?: { code: number; message?: string };
};

export type OtlpFetch = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export type OtlpExporterOptions = {
  endpoint?: string;
  serviceName?: string;
  fetchImpl?: OtlpFetch;
};

function resolveEndpoint(
  env: Record<string, string | undefined> = Bun.env,
): string | undefined {
  if (
    env.AGENT_OS_OTEL_DISABLED === '1' ||
    env.AGENT_OS_OTEL_DISABLED === 'true'
  ) {
    return undefined;
  }
  const raw = env.AGENT_OS_OTEL_ENDPOINT?.trim();
  if (!raw) return undefined;
  return raw.replace(/\/$/, '');
}

export function isOtelEnabled(
  env: Record<string, string | undefined> = Bun.env,
): boolean {
  return Boolean(resolveEndpoint(env));
}

function toAttr(
  key: string,
  value: string | number | boolean | undefined,
): OtlpAttribute | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'string') {
    return { key, value: { stringValue: value } };
  }
  if (typeof value === 'boolean') {
    return { key, value: { boolValue: value } };
  }
  if (Number.isInteger(value)) {
    return { key, value: { intValue: String(value) } };
  }
  return { key, value: { doubleValue: value } };
}

export function spanAttributes(
  attrs: Record<string, string | number | boolean | undefined>,
): OtlpAttribute[] {
  const out: OtlpAttribute[] = [];
  for (const [key, value] of Object.entries(attrs)) {
    const attr = toAttr(key, value);
    if (attr) out.push(attr);
  }
  return out;
}

/**
 * Fire-and-forget export. Never throws.
 */
export async function exportSpans(
  spans: OtlpSpan[],
  options: OtlpExporterOptions = {},
  env: Record<string, string | undefined> = Bun.env,
): Promise<void> {
  if (spans.length === 0) return;
  const endpoint = options.endpoint ?? resolveEndpoint(env);
  if (!endpoint) return;
  const serviceName =
    options.serviceName ?? env.AGENT_OS_OTEL_SERVICE_NAME?.trim() ?? 'agentos';
  const fetchImpl = options.fetchImpl ?? fetch;
  const url = endpoint.endsWith('/v1/traces')
    ? endpoint
    : `${endpoint}/v1/traces`;

  const body = {
    resourceSpans: [
      {
        resource: {
          attributes: [
            {
              key: 'service.name',
              value: { stringValue: serviceName },
            },
          ],
        },
        scopeSpans: [
          {
            scope: { name: 'agentos', version: '0.0.0' },
            spans,
          },
        ],
      },
    ],
  };

  try {
    await fetchImpl(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch {
    // fail-open
  }
}
