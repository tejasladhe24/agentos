import type {
  ExtensionKind,
  ExtensionMetaPermissions,
  RegistryModel,
  ScannedExtension,
} from './types';

/** One action in the aggregated permission catalog API. */
export type PermissionCatalogAction = {
  id: string;
  label: string;
  /** Effective grant id: `<resource>.<action>`. */
  permission: string;
};

/** One resource group in the aggregated permission catalog. */
export type PermissionCatalogResource = {
  resource: string;
  label: string;
  extensionId: string;
  kind: ExtensionKind;
  actions: PermissionCatalogAction[];
};

export type PermissionCatalog = {
  resources: PermissionCatalogResource[];
};

type CatalogSource = Pick<ScannedExtension, 'id' | 'kind' | 'meta'>;

/** Compose `<resource>.<action>` (matches today's string permission ids). */
export function permissionId(resource: string, action: string): string {
  return `${resource}.${action}`;
}

function isEnabledForCatalog(
  ext: CatalogSource,
  enabledById: Record<string, boolean> | null | undefined,
): boolean {
  if (ext.kind === 'builtin') return true;
  if (!enabledById) return true;
  return enabledById[ext.id] !== false;
}

function toCatalogResource(
  ext: CatalogSource,
  perms: ExtensionMetaPermissions,
): PermissionCatalogResource {
  return {
    resource: perms.resource,
    label: perms.label,
    extensionId: ext.id,
    kind: ext.kind,
    actions: perms.actions.map((action) => ({
      id: action.id,
      label: action.label,
      permission: permissionId(perms.resource, action.id),
    })),
  };
}

/**
 * Aggregate `meta.permissions` from scanned extensions.
 * Builtins always included; customer extensions omitted when
 * `enabledById[id] === false`. Duplicate resource ids keep the first entry.
 */
export function buildPermissionCatalog(
  extensions: readonly CatalogSource[],
  enabledById?: Record<string, boolean> | null,
): PermissionCatalog {
  const resources: PermissionCatalogResource[] = [];
  const seenResources = new Set<string>();

  for (const ext of extensions) {
    if (!isEnabledForCatalog(ext, enabledById)) continue;
    const perms = ext.meta.permissions;
    if (!perms) continue;
    if (seenResources.has(perms.resource)) continue;
    seenResources.add(perms.resource);
    resources.push(toCatalogResource(ext, perms));
  }

  resources.sort((a, b) => a.resource.localeCompare(b.resource));
  return { resources };
}

/** Convenience over a full registry model. */
export function buildPermissionCatalogFromRegistry(
  registry: RegistryModel,
  enabledById?: Record<string, boolean> | null,
): PermissionCatalog {
  return buildPermissionCatalog(registry.extensions, enabledById);
}
