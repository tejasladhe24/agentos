import { parseErrorBody } from '@agentos/core/client/lib/host-json';
import { useCallback, useState } from 'react';

import type {
  AccountPermissionCatalogResource,
  AccountPermissionGroup,
} from './account-types';
import {
  parsePermissionCatalogPayload,
  parsePermissionGroupPayload,
  parsePermissionGroupsPayload,
} from './parse-account-payloads';

type ApiLike = {
  fetch: (
    path: string,
    init?: { method?: string; headers?: Record<string, string>; body?: string },
  ) => Promise<{ ok: boolean; body: string }>;
};

type NotificationsLike = {
  show: (message: string, level: 'info' | 'warning' | 'error') => Promise<void>;
};

function upsertGroup(
  prev: AccountPermissionGroup[],
  group: AccountPermissionGroup,
): AccountPermissionGroup[] {
  const idx = prev.findIndex((g) => g.id === group.id);
  if (idx < 0) return [...prev, group];
  const next = [...prev];
  next[idx] = group;
  return next;
}

export function useAccountPermissionGroups(
  api: ApiLike,
  notifications: NotificationsLike,
) {
  const [permissionGroups, setPermissionGroups] = useState<
    AccountPermissionGroup[]
  >([]);
  const [permissionCatalog, setPermissionCatalog] = useState<
    AccountPermissionCatalogResource[]
  >([]);

  const clearPermissionGroups = useCallback(() => {
    setPermissionGroups([]);
    setPermissionCatalog([]);
  }, []);

  const refreshPermissionGroups = useCallback(async () => {
    const [groupsRes, catalogRes] = await Promise.all([
      api.fetch('/permission-groups'),
      api.fetch('/permission-catalog'),
    ]);
    if (groupsRes.ok) {
      try {
        setPermissionGroups(
          parsePermissionGroupsPayload(groupsRes.body).groups,
        );
      } catch {
        setPermissionGroups([]);
      }
    } else {
      setPermissionGroups([]);
    }
    if (catalogRes.ok) {
      try {
        setPermissionCatalog(parsePermissionCatalogPayload(catalogRes.body));
      } catch {
        setPermissionCatalog([]);
      }
    } else {
      setPermissionCatalog([]);
    }
  }, [api]);

  const onRefreshPermissionGroup = useCallback(
    async (groupId: string): Promise<AccountPermissionGroup> => {
      const res = await api.fetch(
        `/permission-groups/${encodeURIComponent(groupId)}`,
      );
      if (!res.ok) {
        throw new Error(
          parseErrorBody(res.body, 'Failed to load permission group'),
        );
      }
      const group = parsePermissionGroupPayload(res.body);
      setPermissionGroups((prev) => upsertGroup(prev, group));
      return group;
    },
    [api],
  );

  const onCreatePermissionGroup = useCallback(
    async (input: {
      name: string;
      description?: string;
      permissions: string[];
    }): Promise<AccountPermissionGroup> => {
      const res = await api.fetch('/permission-groups', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        throw new Error(
          parseErrorBody(res.body, 'Failed to create permission group'),
        );
      }
      const group = parsePermissionGroupPayload(res.body);
      setPermissionGroups((prev) =>
        [...prev.filter((g) => g.id !== group.id), group].sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      );
      await notifications.show(`Group "${group.name}" created`, 'info');
      return group;
    },
    [api, notifications],
  );

  const onUpdatePermissionGroup = useCallback(
    async (
      groupId: string,
      input: { name?: string; description?: string | null },
    ): Promise<void> => {
      const res = await api.fetch(
        `/permission-groups/${encodeURIComponent(groupId)}`,
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(input),
        },
      );
      if (!res.ok) {
        throw new Error(
          parseErrorBody(res.body, 'Failed to update permission group'),
        );
      }
      const group = parsePermissionGroupPayload(res.body);
      setPermissionGroups((prev) => upsertGroup(prev, group));
      await notifications.show('Permission group updated', 'info');
    },
    [api, notifications],
  );

  const onSetPermissionGroupPermissions = useCallback(
    async (groupId: string, permissions: string[]): Promise<void> => {
      const res = await api.fetch(
        `/permission-groups/${encodeURIComponent(groupId)}/permissions`,
        {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ permissions }),
        },
      );
      if (!res.ok) {
        throw new Error(
          parseErrorBody(res.body, 'Failed to update group permissions'),
        );
      }
      const group = parsePermissionGroupPayload(res.body);
      setPermissionGroups((prev) => upsertGroup(prev, group));
    },
    [api],
  );

  const onDeletePermissionGroup = useCallback(
    async (groupId: string): Promise<void> => {
      const res = await api.fetch(
        `/permission-groups/${encodeURIComponent(groupId)}`,
        { method: 'DELETE' },
      );
      if (!res.ok) {
        throw new Error(
          parseErrorBody(res.body, 'Failed to delete permission group'),
        );
      }
      setPermissionGroups((prev) => prev.filter((g) => g.id !== groupId));
      await notifications.show('Permission group deleted', 'info');
    },
    [api, notifications],
  );

  const onAddPermissionGroupMember = useCallback(
    async (groupId: string, userId: string): Promise<void> => {
      const res = await api.fetch(
        `/permission-groups/${encodeURIComponent(groupId)}/members`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ userId }),
        },
      );
      if (!res.ok) {
        throw new Error(
          parseErrorBody(res.body, 'Failed to assign group member'),
        );
      }
      const group = parsePermissionGroupPayload(res.body);
      setPermissionGroups((prev) => upsertGroup(prev, group));
    },
    [api],
  );

  const onRemovePermissionGroupMember = useCallback(
    async (groupId: string, userId: string): Promise<void> => {
      const res = await api.fetch(
        `/permission-groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(userId)}`,
        { method: 'DELETE' },
      );
      if (!res.ok) {
        throw new Error(
          parseErrorBody(res.body, 'Failed to remove group member'),
        );
      }
      const group = parsePermissionGroupPayload(res.body);
      setPermissionGroups((prev) => upsertGroup(prev, group));
    },
    [api],
  );

  return {
    permissionGroups,
    permissionCatalog,
    clearPermissionGroups,
    refreshPermissionGroups,
    onRefreshPermissionGroup,
    onCreatePermissionGroup,
    onUpdatePermissionGroup,
    onSetPermissionGroupPermissions,
    onDeletePermissionGroup,
    onAddPermissionGroupMember,
    onRemovePermissionGroupMember,
  };
}
