import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  buildPermissionCatalogFromRegistry,
  permissionId,
} from '@agentos/core/vite/lib/permission-catalog';
import { scanExtensions } from '@agentos/core/vite/lib/scan-extensions';
import {
  isValidPermissionActionId,
  isValidPermissionResourceId,
} from '@agentos/core/vite/lib/types';

let root: string;
let extensionsDir: string;
let builtinsDir: string;

function writeExtension(dir: string, id: string, meta: unknown): void {
  const extDir = join(dir, id);
  mkdirSync(extDir, { recursive: true });
  writeFileSync(join(extDir, 'meta.json'), JSON.stringify(meta));
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'agentos-perm-meta-'));
  extensionsDir = join(root, 'extensions');
  builtinsDir = join(root, 'builtins');
  mkdirSync(extensionsDir, { recursive: true });
  mkdirSync(builtinsDir, { recursive: true });

  writeExtension(builtinsDir, 'files', {
    name: 'Files',
    permissions: {
      resource: 'files',
      label: 'Files',
      actions: [
        { id: 'read', label: 'View files' },
        { id: 'write', label: 'Upload, edit, delete' },
        { id: 'mounts.manage', label: 'Manage storage mounts' },
      ],
    },
  });
  writeExtension(builtinsDir, 'ai', {
    name: 'AI',
    permissions: {
      resource: 'integrations',
      label: 'Integrations',
      actions: [
        { id: 'manage', label: 'Configure AI, email, and SMS providers' },
      ],
    },
  });
  writeExtension(extensionsDir, 'crm', {
    name: 'CRM',
    permissions: {
      resource: 'crm',
      label: 'CRM',
      actions: [{ id: 'read', label: 'View contacts' }],
    },
  });
  writeExtension(extensionsDir, 'bad', {
    permissions: {
      resource: 'Bad Resource',
      label: 'Nope',
      actions: [{ id: 'read', label: 'x' }],
    },
  });
  writeExtension(extensionsDir, 'empty-actions', {
    permissions: {
      resource: 'empty',
      label: 'Empty',
      actions: [{ id: '!!!', label: 'bad' }],
    },
  });
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

function scan() {
  return scanExtensions({ extensionsDir, builtinsDir });
}

describe('meta.json permissions', () => {
  test('parses valid catalogs including dotted actions', () => {
    const files = scan().extensions.find((e) => e.id === 'files');
    expect(files?.meta.permissions).toEqual({
      resource: 'files',
      label: 'Files',
      actions: [
        { id: 'read', label: 'View files' },
        { id: 'write', label: 'Upload, edit, delete' },
        { id: 'mounts.manage', label: 'Manage storage mounts' },
      ],
    });
    expect(permissionId('files', 'mounts.manage')).toBe('files.mounts.manage');
  });

  test('rejects invalid resource / action ids', () => {
    expect(
      scan().extensions.find((e) => e.id === 'bad')?.meta.permissions,
    ).toBeUndefined();
    expect(
      scan().extensions.find((e) => e.id === 'empty-actions')?.meta.permissions,
    ).toBeUndefined();
  });

  test('validators mirror naming rules', () => {
    expect(isValidPermissionResourceId('files')).toBe(true);
    expect(isValidPermissionResourceId('Bad')).toBe(false);
    expect(isValidPermissionActionId('read')).toBe(true);
    expect(isValidPermissionActionId('roles.manage')).toBe(true);
    expect(isValidPermissionActionId('roles.Manage')).toBe(false);
  });
});

describe('buildPermissionCatalog', () => {
  test('lists files + AI actions with labels', () => {
    const catalog = buildPermissionCatalogFromRegistry(scan());
    const files = catalog.resources.find((r) => r.resource === 'files');
    const ai = catalog.resources.find((r) => r.resource === 'integrations');
    expect(files?.actions.map((a) => a.permission)).toEqual([
      'files.read',
      'files.write',
      'files.mounts.manage',
    ]);
    expect(ai?.actions).toEqual([
      {
        id: 'manage',
        label: 'Configure AI, email, and SMS providers',
        permission: 'integrations.manage',
      },
    ]);
    expect(catalog.resources.find((r) => r.resource === 'crm')).toBeDefined();
  });

  test('omits disabled customer extensions; builtins stay', () => {
    const catalog = buildPermissionCatalogFromRegistry(scan(), {
      crm: false,
    });
    expect(catalog.resources.find((r) => r.resource === 'crm')).toBeUndefined();
    expect(catalog.resources.find((r) => r.resource === 'files')).toBeDefined();
  });
});
