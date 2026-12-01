/**
 * Platform control-plane constants (tickets 181, 194; ADR 007 / 008).
 * Collections live in db-store platform scope (ADR 004). The `connections`
 * collection holds encrypted BYO database strings and is never returned by any
 * API.
 */

export const CLIENTS_COLLECTION = 'agentos_clients';
export const PROJECTS_COLLECTION = 'agentos_projects';
export const PROJECT_ENVIRONMENTS_COLLECTION = 'agentos_project_environments';
export const PROJECT_CONNECTIONS_COLLECTION = 'agentos_project_connections';

/** Always on; a project can never disable these (ADR 008). */
export const LOCKED_CORE_CAPABILITIES = [
  'auth',
  'db-store',
  'gateway',
  'events',
  'audit',
] as const;

/** Optional platform modules. Default on for new projects (ADR 008, ADR 009). */
export const OPTIONAL_CAPABILITIES = [
  'files',
  'storage',
  'ai',
  'email',
  'sms',
  'otel',
  'workflows',
  'sandboxes',
] as const;

/** Provisioned on every project create (ticket 194). */
export const DEFAULT_ENVIRONMENT_SLUGS = [
  'development',
  'release-candidate',
  'production',
] as const;

export const PLAN_TIERS = ['payg', 'pro', 'enterprise'] as const;
export const BUILTIN_POOLS = ['shared', 'dedicated'] as const;
export const ENVIRONMENT_STATUSES = [
  'idle',
  'deploying',
  'ready',
  'failed',
] as const;

export const CONNECTION_ALG = 'AES-256-GCM' as const;

export const MAX_NAME_LENGTH = 120;
export const MAX_SLUG_LENGTH = 63;
export const MAX_URL_LENGTH = 2048;

/** DNS-label style slug: lowercase letters, digits, hyphens; 1–63 chars. */
export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
