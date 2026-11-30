/**
 * HMAC helpers for durable-function invoke RPC (ticket 140).
 */

import { hmacSha256Hex, timingSafeEqualString } from './hmac';

export const FUNCTIONS_HMAC_HEADER = 'x-agentos-functions-signature';
export const FUNCTIONS_TS_HEADER = 'x-agentos-functions-timestamp';

/** Default replay window for scheduler → extension invokes. */
export const FUNCTIONS_HMAC_REPLAY_WINDOW_MS = 5 * 60 * 1000;

/** Canonical signing payload: `${timestamp}.${body}`. */
export function functionsSignPayload(timestamp: string, body: string): string {
  return `${timestamp}.${body}`;
}

export async function signFunctionsRequest(
  secret: string,
  body: string,
  nowMs = Date.now(),
): Promise<{ timestamp: string; signature: string }> {
  const timestamp = String(nowMs);
  const signature = await hmacSha256Hex(
    secret,
    functionsSignPayload(timestamp, body),
  );
  return { timestamp, signature };
}

export async function verifyFunctionsRequest(
  secret: string,
  body: string,
  timestampHeader: string | null,
  signatureHeader: string | null,
  nowMs = Date.now(),
  windowMs = FUNCTIONS_HMAC_REPLAY_WINDOW_MS,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!timestampHeader || !signatureHeader) {
    return { ok: false, reason: 'missing signature headers' };
  }
  const ts = Number(timestampHeader);
  if (!Number.isFinite(ts)) {
    return { ok: false, reason: 'invalid timestamp' };
  }
  if (Math.abs(nowMs - ts) > windowMs) {
    return { ok: false, reason: 'timestamp outside replay window' };
  }
  const expected = await hmacSha256Hex(
    secret,
    functionsSignPayload(timestampHeader, body),
  );
  if (!timingSafeEqualString(expected, signatureHeader)) {
    return { ok: false, reason: 'bad signature' };
  }
  return { ok: true };
}
