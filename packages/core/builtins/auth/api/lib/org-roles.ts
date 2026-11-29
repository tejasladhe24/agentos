/** Canonical org membership roles (ticket 155 / epic 154). */

export const ORG_ROLE_ORG_ADMIN = 'org_admin';
export const ORG_ROLE_MEMBER = 'org_member';

/** Assignable org membership roles (Members UI / invite APIs). */
export const ORG_MEMBERSHIP_ROLES = [
  ORG_ROLE_ORG_ADMIN,
  ORG_ROLE_MEMBER,
] as const;

export type OrgMembershipRole = (typeof ORG_MEMBERSHIP_ROLES)[number];

const ORG_MEMBERSHIP_ROLE_SET = new Set<string>(ORG_MEMBERSHIP_ROLES);

/** Legacy → canonical org membership role map (ticket 155). */
const LEGACY_ORG_ROLE_MAP: Record<string, OrgMembershipRole> = {
  owner: ORG_ROLE_ORG_ADMIN,
  admin: ORG_ROLE_ORG_ADMIN,
  org_admin: ORG_ROLE_ORG_ADMIN,
  member: ORG_ROLE_MEMBER,
  viewer: ORG_ROLE_MEMBER,
  reviewer: ORG_ROLE_MEMBER,
  sales: ORG_ROLE_MEMBER,
  org_member: ORG_ROLE_MEMBER,
};

export function normalizeOrgRole(role: string): string {
  return role.trim();
}

/**
 * Map a stored / requested org membership role to the fixed catalog.
 * Unknown strings return `null` (caller should reject assignment).
 */
export function canonicalizeOrgMembershipRole(
  role: string,
): OrgMembershipRole | null {
  const normalized = normalizeOrgRole(role).toLowerCase();
  if (!normalized) return null;
  return LEGACY_ORG_ROLE_MAP[normalized] ?? null;
}

/** True when `role` is (or maps to) an assignable membership role. */
export function isOrgMembershipRole(role: string): boolean {
  return canonicalizeOrgMembershipRole(role) !== null;
}

/** True when the role is canonical `org_admin` (including legacy owner/admin). */
export function isOrgAdminRole(role: string): boolean {
  return canonicalizeOrgMembershipRole(role) === ORG_ROLE_ORG_ADMIN;
}

/** True when the role is already one of the two fixed membership names. */
export function isCanonicalOrgMembershipRole(role: string): boolean {
  return ORG_MEMBERSHIP_ROLE_SET.has(normalizeOrgRole(role));
}
