/** Tenancy knobs for `agentos.config.ts` (ticket 121). */

export const ORG_ADMIN_CAPABILITIES = [
  'members',
  'integrations',
  'storage',
  'retention',
  'sso',
  'roles',
] as const;

export type OrgAdminCapability = (typeof ORG_ADMIN_CAPABILITIES)[number];

export type TenancyOrgsMode = 'single' | 'multi';

/** Consumer-facing partial tenancy config. */
export type AgentosTenancyConfig = {
  /**
   * `multi` — many orgs, self-serve create + switch (default).
   * `single` — one company workspace; create/switch hidden.
   */
  orgs?: TenancyOrgsMode;
  /** Default: true when multi, false when single. */
  orgSwitching?: boolean;
  /**
   * Org-settings capabilities an `org_admin` may exercise.
   * Operators always can. @default all capabilities
   */
  orgAdminCan?: OrgAdminCapability[];
};

/** Fully resolved tenancy (runtime + virtual config). */
export type ResolvedTenancy = {
  orgs: TenancyOrgsMode;
  orgSwitching: boolean;
  orgAdminCan: OrgAdminCapability[];
};

const ALL_CAPABILITIES: OrgAdminCapability[] = [...ORG_ADMIN_CAPABILITIES];

function isOrgAdminCapability(value: unknown): value is OrgAdminCapability {
  return (
    typeof value === 'string' &&
    (ORG_ADMIN_CAPABILITIES as readonly string[]).includes(value)
  );
}

/**
 * Resolve tenancy with defaults. `orgs: 'single'` forces `orgSwitching: false`.
 * Invalid `orgAdminCan` entries are dropped; empty list → all capabilities.
 */
export function resolveTenancy(
  input: AgentosTenancyConfig | undefined | null = {},
): ResolvedTenancy {
  const raw = input ?? {};
  const orgs: TenancyOrgsMode = raw.orgs === 'single' ? 'single' : 'multi';
  const orgSwitching = orgs === 'single' ? false : (raw.orgSwitching ?? true);

  const parsed = Array.isArray(raw.orgAdminCan)
    ? raw.orgAdminCan.filter(isOrgAdminCapability)
    : ALL_CAPABILITIES;
  const orgAdminCan =
    parsed.length > 0 ? [...new Set(parsed)] : ALL_CAPABILITIES;

  return { orgs, orgSwitching, orgAdminCan };
}

/** True when an org admin may exercise `capability` under resolved tenancy. */
export function tenancyAllowsOrgAdmin(
  tenancy: ResolvedTenancy,
  capability: OrgAdminCapability,
): boolean {
  return tenancy.orgAdminCan.includes(capability);
}
