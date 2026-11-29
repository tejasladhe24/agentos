import { z } from 'zod';

import type {
  AccountOrgMember,
  AccountPermissionCatalogResource,
  AccountPermissionGroup,
} from '../lib/account-types';

export function isOrgAdminMembership(role: string): boolean {
  return role === 'org_admin' || role === 'owner' || role === 'admin';
}

export function parsePermissionsInput(raw: string): string[] {
  return [
    ...new Set(
      raw
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0),
    ),
  ];
}

export function formatPermissionsSummary(
  permissions: readonly string[],
): string {
  if (permissions.length === 0) return 'No permissions';
  if (permissions.length <= 3) return permissions.join(', ');
  return `${permissions.slice(0, 3).join(', ')} +${permissions.length - 3}`;
}

export const groupFormSchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  description: z.string(),
  resource: z.string(),
  advancedPermissions: z.string(),
});

export type GroupFormValues = z.infer<typeof groupFormSchema>;

export type AccountPermissionGroupsSectionProps = {
  groups: AccountPermissionGroup[];
  catalog: AccountPermissionCatalogResource[];
  members: AccountOrgMember[];
  isAdmin?: boolean;
  busy?: boolean;
  onRefreshGroup: (groupId: string) => Promise<AccountPermissionGroup>;
  onCreateGroup: (input: {
    name: string;
    description?: string;
    permissions: string[];
  }) => Promise<AccountPermissionGroup>;
  onUpdateGroup: (
    groupId: string,
    input: { name?: string; description?: string | null },
  ) => Promise<void>;
  onSetGroupPermissions: (
    groupId: string,
    permissions: string[],
  ) => Promise<void>;
  onDeleteGroup: (groupId: string) => Promise<void>;
  onAddMember: (groupId: string, userId: string) => Promise<void>;
  onRemoveMember: (groupId: string, userId: string) => Promise<void>;
};
