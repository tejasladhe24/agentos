/** Canonical org membership roles (ticket 121). */

export const ORG_ROLE_ORG_ADMIN = 'org_admin';
export const ORG_ROLE_MEMBER = 'member';
export const ORG_ROLE_VIEWER = 'viewer';

export function normalizeOrgRole(role: string): string {
  return role.trim();
}

/** True when the role is canonical `org_admin`. */
export function isOrgAdminRole(role: string): boolean {
  const normalized = normalizeOrgRole(role);
  return normalized === ORG_ROLE_ORG_ADMIN;
}
