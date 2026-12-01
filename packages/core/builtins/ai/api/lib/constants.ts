/** Default upstream port — must match `meta.json`. */
export const AI_PORT = 6113;

/** Default Vite gateway origin for registry + tool HTTP. */
export const DEFAULT_GATEWAY_URL = 'http://127.0.0.1:5173';

/** Max attachments per generate request. */
export const MAX_ATTACHMENTS = 8;

/** Max decoded bytes per attachment. */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/** Max total decoded bytes across all attachments. */
export const MAX_ATTACHMENTS_TOTAL_BYTES = 20 * 1024 * 1024;

/** MIME types accepted for multimodal generate inputs. */
export const ALLOWED_ATTACHMENT_MEDIA_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

/** Catalog permission: run generate/chat/embed/image. */
export const PERMISSION_AI_USE = 'ai.use';

/**
 * Tenant collection for per-org period counters (ticket 125 foundation).
 * Soft-tenancy via db-store `X-AgentOS-Org-Id` — not a platform collection.
 */
export const USAGE_COUNTERS_COLLECTION = 'usage_counters';

/** Platform-key AI token meter (input + output; image/embed units when no tokens). */
export const METER_AI_PLATFORM_TOKENS = 'ai.platform.tokens';

/** Org BYOK AI token meter (visible, not limited by the platform gate). */
export const METER_AI_ORG_TOKENS = 'ai.org.tokens';

/** Platform-key AI spend in USD cents (ticket 178). */
export const METER_AI_PLATFORM_SPEND_CENTS = 'ai.platform.spend_cents';

/** Org BYOK AI spend in USD cents (visible; not gated). */
export const METER_AI_ORG_SPEND_CENTS = 'ai.org.spend_cents';
