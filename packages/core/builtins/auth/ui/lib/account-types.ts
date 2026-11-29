export type AccountOrgMembership = {
  id: string;
  name: string;
  role: string;
};

export type AccountRoleEntry = {
  role: string;
  permissions: string[];
};

/** One permission group from `GET /permission-groups` (ticket 157/158). */
export type AccountPermissionGroup = {
  id: string;
  orgId: string;
  name: string;
  description: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  permissions?: string[];
  memberUserIds?: string[];
};

export type AccountPermissionCatalogAction = {
  id: string;
  label: string;
  permission: string;
};

export type AccountPermissionCatalogResource = {
  resource: string;
  label: string;
  extensionId: string;
  kind: string;
  actions: AccountPermissionCatalogAction[];
};

export type AccountOrgMember = {
  userId: string;
  email: string;
  name: string;
  role: string;
};

export type AccountOrgInvite = {
  id: string;
  orgId: string;
  email: string;
  role: string;
  invitedBy: string;
  createdAt: string;
};

export type AccountSessionView = {
  user: { id: string; email: string; name: string } | null;
  roles: string[];
  orgId: string | null;
  orgs: AccountOrgMembership[];
  /** Deployment-wide system admin (ticket 155). */
  isSystemAdmin?: boolean;
  /** @deprecated Prefer `isSystemAdmin` (ticket 155). */
  isOperator?: boolean;
  /** True while viewing as another user (ticket 160). */
  impersonating?: boolean;
  actorUserId?: string | null;
  actor?: { id: string; email: string; name: string } | null;
  tenancy?: {
    orgs: 'single' | 'multi';
    orgSwitching: boolean;
    orgAdminCan: string[];
  };
  joinCandidate?: {
    orgId: string;
    orgName: string;
    domain: string;
  } | null;
  pendingJoinRequest?: {
    id: string;
    orgId: string;
    orgName: string;
    status: string;
  } | null;
};

export type AccountSsoConnection = {
  providerId: string;
  orgId: string;
  name: string;
  providerType: 'oidc' | 'saml';
  issuer: string | null;
  clientId: string | null;
  discoveryEndpoint: string | null;
  samlMetadataUrl: string | null;
  defaultRole: string;
  enabled: boolean;
  hasSecret?: boolean;
};

export type AccountSsoDomain = {
  id: string;
  orgId: string;
  domain: string;
  providerId: string | null;
  verificationToken: string;
  verifiedAt: string | null;
};

export type AccountSsoPolicy = {
  orgId: string;
  ssoRequired: boolean;
  updatedAt: string;
};

const ADMIN_ROLES = new Set([
  'system_admin',
  'org_admin',
  // Legacy aliases accepted until sessions are fully migrated.
  'admin',
  'operator',
]);

export function isAdminSessionRoles(roles: readonly string[]): boolean {
  return roles.some((role) => ADMIN_ROLES.has(role));
}

/** Membership roles shown in Organization › Members pickers (ticket 155). */
export const MEMBERSHIP_ROLE_OPTIONS = ['org_admin', 'org_member'] as const;
