import { afterEach, describe, expect, test } from 'bun:test';
import {
  AUTH_HEALTH_PATH,
  BackendUnavailableError,
  ensureBackendReady,
  GATEWAY_HEALTH_PATH,
  resetBackendReadyCache,
  waitForBackendReady,
  type HealthFetch,
} from '@agentos/core/shell/lib';

function okResponse(): Response {
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function failResponse(status: number): Response {
  return new Response('bad gateway', { status });
}

afterEach(() => {
  resetBackendReadyCache();
});

describe('waitForBackendReady', () => {
  test('succeeds on the first attempt when both health paths are OK', async () => {
    const seen: string[] = [];
    const fetchFn: HealthFetch = async (input) => {
      seen.push(input);
      return okResponse();
    };

    await waitForBackendReady({
      fetch: fetchFn,
      sleep: async () => {
        throw new Error('should not sleep on first success');
      },
    });

    expect(seen).toEqual([GATEWAY_HEALTH_PATH, AUTH_HEALTH_PATH]);
  });

  test('retries every interval until health succeeds', async () => {
    let gatewayFailuresLeft = 2;
    const sleeps: number[] = [];
    const fetchFn: HealthFetch = async (input) => {
      if (input === GATEWAY_HEALTH_PATH && gatewayFailuresLeft > 0) {
        gatewayFailuresLeft -= 1;
        return failResponse(502);
      }
      return okResponse();
    };

    await waitForBackendReady({
      fetch: fetchFn,
      intervalMs: 2_000,
      maxAttempts: 10,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });

    expect(gatewayFailuresLeft).toBe(0);
    expect(sleeps).toEqual([2_000, 2_000]);
  });

  test('throws BackendUnavailableError after maxAttempts', async () => {
    let attempts = 0;
    const fetchFn: HealthFetch = async () => {
      attempts += 1;
      return failResponse(502);
    };

    await expect(
      waitForBackendReady({
        fetch: fetchFn,
        maxAttempts: 10,
        intervalMs: 1,
        sleep: async () => {},
      }),
    ).rejects.toBeInstanceOf(BackendUnavailableError);

    // Each attempt probes gateway first; gateway fails → one fetch per attempt.
    expect(attempts).toBe(10);
  });

  test('requires auth health even when gateway is already OK', async () => {
    const fetchFn: HealthFetch = async (input) => {
      if (input === GATEWAY_HEALTH_PATH) return okResponse();
      return failResponse(502);
    };

    await expect(
      waitForBackendReady({
        fetch: fetchFn,
        maxAttempts: 3,
        sleep: async () => {},
      }),
    ).rejects.toBeInstanceOf(BackendUnavailableError);
  });
});

describe('ensureBackendReady', () => {
  test('caches success for the page lifetime', async () => {
    let calls = 0;
    const wait = async () => {
      calls += 1;
    };

    await ensureBackendReady(wait);
    await ensureBackendReady(wait);
    expect(calls).toBe(1);
  });

  test('clears the cache when wait fails so a later call can retry', async () => {
    let calls = 0;
    const wait = async () => {
      calls += 1;
      throw new BackendUnavailableError('down');
    };

    await expect(ensureBackendReady(wait)).rejects.toBeInstanceOf(
      BackendUnavailableError,
    );
    await expect(ensureBackendReady(wait)).rejects.toBeInstanceOf(
      BackendUnavailableError,
    );
    expect(calls).toBe(2);
  });
});
