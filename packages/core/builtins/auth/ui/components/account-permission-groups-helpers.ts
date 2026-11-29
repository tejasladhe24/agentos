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

/** Split stored grants into catalog-backed ids vs unknown (advanced) paste. */
export function partitionGroupPermissions(
  catalog: readonly AccountPermissionCatalogResource[],
  permissions: readonly string[],
): { selected: string[]; leftovers: string[] } {
  const catalogIds = new Set(
    catalog.flatMap((r) => r.actions.map((a) => a.permission)),
  );
  const selected: string[] = [];
  const leftovers: string[] = [];
  for (const permission of [...new Set(permissions)]) {
    if (catalogIds.has(permission)) selected.push(permission);
    else leftovers.push(permission);
  }
  selected.sort();
  leftovers.sort();
  return { selected, leftovers };
}

export function togglePermission(
  selected: readonly string[],
  permission: string,
  on: boolean,
): string[] {
  if (on) {
    if (selected.includes(permission)) return [...selected];
    return [...selected, permission].sort();
  }
  return selected.filter((p) => p !== permission);
}

export function setResourcePermissions(
  selected: readonly string[],
  resource: AccountPermissionCatalogResource,
  on: boolean,
): string[] {
  const ids = new Set(resource.actions.map((a) => a.permission));
  if (on) {
    return [...new Set([...selected, ...ids])].sort();
  }
  return selected.filter((p) => !ids.has(p));
}

export function resourceSelectionState(
  selected: readonly string[],
  resource: AccountPermissionCatalogResource,
): { checked: number; total: number; all: boolean; some: boolean } {
  const total = resource.actions.length;
  const checked = resource.actions.filter((a) =>
    selected.includes(a.permission),
  ).length;
  return {
    checked,
    total,
    all: total > 0 && checked === total,
    some: checked > 0 && checked < total,
  };
}

export const groupFormSchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  description: z.string(),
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
