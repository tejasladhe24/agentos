/** Tenant collection shared by AI / email / SMS / storage meters (ticket 125). */
export const USAGE_COUNTERS_COLLECTION = 'usage_counters';

export const METER_AI_PLATFORM_TOKENS = 'ai.platform.tokens';
export const METER_AI_ORG_TOKENS = 'ai.org.tokens';
/** Platform-key AI spend in USD cents (ticket 178). */
export const METER_AI_PLATFORM_SPEND_CENTS = 'ai.platform.spend_cents';
/** Org BYOK AI spend in USD cents (visible; not gated). */
export const METER_AI_ORG_SPEND_CENTS = 'ai.org.spend_cents';
export const METER_EMAIL_PLATFORM = 'email.platform';
export const METER_EMAIL_ORG = 'email.org';
export const METER_SMS_PLATFORM = 'sms.platform';
export const METER_SMS_ORG = 'sms.org';
export const METER_STORAGE_PLATFORM_BYTES = 'storage.platform.bytes';

export const USAGE_LIMIT_REACHED = 'usage_limit_reached';
