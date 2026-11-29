export type AccountOrgMembership = {
  id: string;
  name: string;
  role: string;
};

export type AccountRoleEntry = {
  role: string;
  permissions: string[];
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
  isOperator?: boolean;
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

const ADMIN_ROLES = new Set(['admin', 'org_admin', 'operator']);

export function isAdminSessionRoles(roles: readonly string[]): boolean {
  return roles.some((role) => ADMIN_ROLES.has(role));
}
