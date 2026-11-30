import {
  FUNCTIONS_HMAC_HEADER,
  FUNCTIONS_TS_HEADER,
  signFunctionsRequest,
} from '@agentos/core/api/functions-hmac';

import type { InvokeRequest, InvokeResponse } from './types';

export {
  FUNCTIONS_HMAC_HEADER,
  FUNCTIONS_TS_HEADER,
  functionsSignPayload,
  signFunctionsRequest,
  verifyFunctionsRequest,
} from '@agentos/core/api/functions-hmac';

export async function invokeFunctionHandler(
  url: string,
  secret: string,
  request: InvokeRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<InvokeResponse> {
  const body = JSON.stringify(request);
  const { timestamp, signature } = await signFunctionsRequest(secret, body);
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      [FUNCTIONS_TS_HEADER]: timestamp,
      [FUNCTIONS_HMAC_HEADER]: signature,
    },
    body,
  });
  if (res.status === 503) {
    const payload = (await res.json().catch(() => null)) as {
      status?: string;
    } | null;
    if (payload?.status === 'paused') {
      return { status: 'paused', fencingEpoch: request.fencingEpoch };
    }
  }
  if (!res.ok) {
    const detail = await res.text();
    return {
      status: 'error',
      error: `invoke failed (${res.status}): ${detail || res.statusText}`,
      fencingEpoch: request.fencingEpoch,
    };
  }
  return (await res.json()) as InvokeResponse;
}
