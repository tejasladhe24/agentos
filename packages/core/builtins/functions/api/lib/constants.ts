/** Default upstream port — must match `meta.json`. */
export const FUNCTIONS_PORT = 6122;

/** Default db-store peer port. */
export const DEFAULT_DB_STORE_PORT = 6111;

/** Org-scoped run documents (soft-tenancy via orgId field). */
export const FUNCTION_RUNS_COLLECTION = 'function_runs';

/** Step memo documents keyed by runId + stepKey. */
export const FUNCTION_STEPS_COLLECTION = 'function_steps';

/** Active wait predicates for suspended runs. */
export const FUNCTION_WAITS_COLLECTION = 'function_waits';

/** Platform sentinel for scheduler cursor / config docs. */
export const PLATFORM_ORG_ID = '__platform__';

export const DEFAULT_LEASE_MS = 30_000;
export const DEFAULT_MAX_ATTEMPTS = 5;
export const DEFAULT_TICK_MS = 1_000;
export const DEFAULT_CLAIM_LIMIT = 20;
export const DEFAULT_WAIT_TIMEOUT = '7d';

/** HMAC replay window for scheduler → extension invokes. */
export const HMAC_REPLAY_WINDOW_MS = 5 * 60 * 1000;
