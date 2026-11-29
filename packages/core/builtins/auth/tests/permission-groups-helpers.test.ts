import { describe, expect, test } from 'bun:test';

import type { AccountPermissionCatalogResource } from '../ui/lib/account-types';
import {
  partitionGroupPermissions,
  resourceSelectionState,
  setResourcePermissions,
  togglePermission,
} from '../ui/components/account-permission-groups-helpers';

const catalog: AccountPermissionCatalogResource[] = [
  {
    resource: 'files',
    label: 'Files',
    extensionId: 'files',
    kind: 'builtin',
    actions: [
      { id: 'read', label: 'Read', permission: 'files.read' },
      { id: 'write', label: 'Write', permission: 'files.write' },
    ],
  },
  {
    resource: 'ai',
    label: 'AI',
    extensionId: 'ai',
    kind: 'builtin',
    actions: [{ id: 'use', label: 'Use', permission: 'ai.use' }],
  },
];

describe('permission group policy helpers', () => {
  test('partitionGroupPermissions separates catalog vs unknown ids', () => {
    expect(
      partitionGroupPermissions(catalog, [
        'files.write',
        'custom.thing',
        'ai.use',
        'files.write',
      ]),
    ).toEqual({
      selected: ['ai.use', 'files.write'],
      leftovers: ['custom.thing'],
    });
  });

  test('toggle and resource select-all update the grant set', () => {
    let selected = togglePermission([], 'files.read', true);
    expect(selected).toEqual(['files.read']);
    selected = setResourcePermissions(selected, catalog[0]!, true);
    expect(selected).toEqual(['files.read', 'files.write']);
    expect(resourceSelectionState(selected, catalog[0]!).all).toBe(true);
    selected = setResourcePermissions(selected, catalog[0]!, false);
    expect(selected).toEqual([]);
  });
});
