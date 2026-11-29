import type {
  AccountOrgInvite,
  AccountOrgMember,
  AccountPermissionCatalogResource,
  AccountPermissionGroup,
  AccountRoleEntry,
  AccountSessionView,
} from './account-types';

export type AuthSettingsSectionId =
  'profile' | 'organization' | 'permissions' | 'sso';

export function parseAuthSettingsSection(raw: string): AuthSettingsSectionId {
  if (raw === 'organization' || raw === 'roles') return 'organization';
  if (raw === 'permissions' || raw === 'permission-groups')
    return 'permissions';
  if (raw === 'sso') return 'sso';
  return 'profile';
}

export function parseSession(body: string): AccountSessionView {
  const data = JSON.parse(body) as AccountSessionView;
  const isSystemAdmin = data.isSystemAdmin === true || data.isOperator === true;
  return {
    user: data.user ?? null,
    roles: data.roles ?? [],
    orgId: data.orgId ?? null,
    orgs: data.orgs ?? [],
    isSystemAdmin,
    isOperator: isSystemAdmin,
    impersonating: data.impersonating === true,
    actorUserId: data.actorUserId ?? null,
    actor: data.actor ?? null,
    tenancy: data.tenancy,
    joinCandidate: data.joinCandidate ?? null,
    pendingJoinRequest: data.pendingJoinRequest ?? null,
  };
}

export function parseRolesPayload(body: string): AccountRoleEntry[] {
  const data = JSON.parse(body) as {
    roles?: string[];
    permissions?: Array<{ role: string; permission: string }>;
  };
  const permsByRole = new Map<string, string[]>();
  for (const role of data.roles ?? []) {
    permsByRole.set(role, []);
  }
  for (const row of data.permissions ?? []) {
    const list = permsByRole.get(row.role) ?? [];
    list.push(row.permission);
    permsByRole.set(row.role, list);
  }
  return [...permsByRole.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([role, permissions]) => ({ role, permissions }));
}

export function parseMembersPayload(body: string): {
  members: AccountOrgMember[];
  invites: AccountOrgInvite[];
} {
  const data = JSON.parse(body) as {
    members?: AccountOrgMember[];
    invites?: AccountOrgInvite[];
  };
  return {
    members: data.members ?? [],
    invites: data.invites ?? [],
  };
}

export function parsePermissionGroupsPayload(body: string): {
  orgId: string | null;
  groups: AccountPermissionGroup[];
} {
  const data = JSON.parse(body) as {
    orgId?: string;
    groups?: AccountPermissionGroup[];
  };
  return {
    orgId: data.orgId ?? null,
    groups: data.groups ?? [],
  };
}

export function parsePermissionGroupPayload(
  body: string,
): AccountPermissionGroup {
  const data = JSON.parse(body) as { group?: AccountPermissionGroup };
  if (!data.group?.id) {
    throw new Error('invalid permission group payload');
  }
  return data.group;
}

export function parsePermissionCatalogPayload(
  body: string,
): AccountPermissionCatalogResource[] {
  const data = JSON.parse(body) as {
    resources?: AccountPermissionCatalogResource[];
  };
  return data.resources ?? [];
}
