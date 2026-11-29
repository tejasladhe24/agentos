/** Gateway process readiness (does not probe child APIs). */
export const GATEWAY_HEALTH_PATH = '/healthz';

/** Auth builtin via gateway — fails with 502 until the child is listening. */
export const AUTH_HEALTH_PATH = '/api/ext/auth/health';

export const BACKEND_HEALTH_INTERVAL_MS = 2_000;
export const BACKEND_HEALTH_MAX_ATTEMPTS = 10;

export class BackendUnavailableError extends Error {
  readonly name = 'BackendUnavailableError';

  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
  }
}

/** Minimal fetch shape used by the health poller (tests need not match `typeof fetch`). */
export type HealthFetch = (
  input: string,
  init?: { method?: string; cache?: RequestCache },
) => Promise<Response>;

export type WaitForBackendReadyOptions = {
  /** Override `fetch` (tests). */
  fetch?: HealthFetch;
  /** Paths that must all return OK. */
  paths?: readonly string[];
  /** Delay between attempts after the first (default 2000). */
  intervalMs?: number;
  /** Inclusive attempt budget (default 10). */
  maxAttempts?: number;
  /** Override `setTimeout` sleep (tests). */
  sleep?: (ms: number) => Promise<void>;
};

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function probePath(fetchFn: HealthFetch, path: string): Promise<void> {
  const res = await fetchFn(path, {
    method: 'GET',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`${path} returned ${res.status}`);
  }
}

/**
 * Poll gateway + auth health until both are OK, or throw after the attempt budget.
 *
 * Used during Shell / public-auth boot so Cloudflare cold starts wait under
 * "Checking session…" instead of surfacing immediate 502s from `/session`.
 */
export async function waitForBackendReady(
  options: WaitForBackendReadyOptions = {},
): Promise<void> {
  const fetchFn = options.fetch ?? fetch;
  const paths = options.paths ?? [GATEWAY_HEALTH_PATH, AUTH_HEALTH_PATH];
  const intervalMs = options.intervalMs ?? BACKEND_HEALTH_INTERVAL_MS;
  const maxAttempts = options.maxAttempts ?? BACKEND_HEALTH_MAX_ATTEMPTS;
  const sleep = options.sleep ?? defaultSleep;

  if (maxAttempts < 1) {
    throw new BackendUnavailableError(
      'Backend did not become ready (no attempts configured)',
    );
  }

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      for (const path of paths) {
        await probePath(fetchFn, path);
      }
      return;
    } catch (error) {
      lastError = error;
    }
    if (attempt < maxAttempts) {
      await sleep(intervalMs);
    }
  }

  throw new BackendUnavailableError(
    `Backend did not become ready after ${maxAttempts} attempts`,
    { cause: lastError },
  );
}

/** Page-lifetime cache so navigations after boot skip re-polling. */
let readyPromise: Promise<void> | null = null;

/**
 * Ensure backend health once per page load. Clears the cache on failure so a
 * later retry (reload / error reset) can poll again.
 */
export function ensureBackendReady(
  wait: () => Promise<void> = waitForBackendReady,
): Promise<void> {
  readyPromise ??= wait().catch((error: unknown) => {
    readyPromise = null;
    throw error;
  });
  return readyPromise;
}

/** Test helper — drop the cached ready promise. */
export function resetBackendReadyCache(): void {
  readyPromise = null;
}
