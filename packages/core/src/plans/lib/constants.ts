export const PLANS_COLLECTION = 'agentos_plans';
export const ORG_PLANS_COLLECTION = 'agentos_org_plans';

/** Seeded default plan for new orgs on multi-tenant deploys. */
export const DEFAULT_PLAN_ID = 'default';

export const DEFAULT_PLAN_NAME = 'Default';

/** Error code when an extension is outside the org plan (ticket 124). */
export const FEATURE_NOT_IN_PLAN = 'feature_not_in_plan';

/** Error code when seat quota is exhausted. */
export const SEAT_LIMIT_REACHED = 'seat_limit_reached';

/** Error code when platform storage quota is exhausted. */
export const STORAGE_LIMIT_REACHED = 'storage_limit_reached';
