/**
 * Aggregated extension permission catalogs for Settings / policy editors
 * (ticket 156). Scans builtins + customer extensions and soft-filters by
 * gateway enable-state when available.
 */

import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildPermissionCatalogFromRegistry,
  scanExtensions,
  type PermissionCatalog,
} from '@agentos/core/vite/lib/index';

/** Resolve `packages/core/builtins` from this auth lib file. */
export function resolveBuiltinsDir(): string {
  // …/builtins/auth/api/lib → …/builtins
  return resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
}

/** Customer extensions dir (env override or `<cwd>/extensions`). */
export function resolveExtensionsDir(): string {
  const fromEnv = Bun.env.AGENT_OS_EXTENSIONS_DIR?.trim();
  if (fromEnv) return resolve(fromEnv);
  return resolve(process.cwd(), 'extensions');
}

async function fetchEnableOverrides(
  appOrigin: string | undefined,
): Promise<Record<string, boolean> | null> {
  const origin = appOrigin?.trim().replace(/\/+$/, '');
  if (!origin) return null;
  try {
    const res = await fetch(`${origin}/api/extensions/enable-state`, {
      signal: AbortSignal.timeout(2_000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { enabledById?: unknown };
    if (
      typeof body.enabledById !== 'object' ||
      body.enabledById === null ||
      Array.isArray(body.enabledById)
    ) {
      return null;
    }
    const out: Record<string, boolean> = {};
    for (const [id, value] of Object.entries(body.enabledById)) {
      if (typeof value === 'boolean') out[id] = value;
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * Build the live permission catalog from the filesystem registry.
 * Soft-fails enable-state lookup (includes all scanned catalogs).
 */
export async function loadPermissionCatalog(options?: {
  builtinsDir?: string;
  extensionsDir?: string;
  appOrigin?: string;
  enabledById?: Record<string, boolean> | null;
}): Promise<PermissionCatalog> {
  const builtinsDir = options?.builtinsDir ?? resolveBuiltinsDir();
  const extensionsDir = options?.extensionsDir ?? resolveExtensionsDir();

  const registry = scanExtensions({ builtinsDir, extensionsDir });

  const enabledById =
    options?.enabledById !== undefined
      ? options.enabledById
      : await fetchEnableOverrides(
          options?.appOrigin ?? Bun.env.AGENT_OS_GLOBAL_APP_ORIGIN,
        );

  return buildPermissionCatalogFromRegistry(registry, enabledById);
}
