import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { parseDefineFunctionSource } from '../../vite/lib/scan-functions';
import type { ExtensionFunctionDescriptor } from '../../vite/lib/types';

type MetaLite = {
  api?: { language?: string; port?: number };
  service?: { port?: number; mount?: string };
  functions?: Array<{
    id?: string;
    on?: string | string[];
    match?: { path: string; value?: unknown };
    concurrency?: number;
    idempotencyKey?: string;
  }>;
};

type RegistryTarget = 'bun' | 'service';

type ScannedFn = ExtensionFunctionDescriptor & { target: RegistryTarget };

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Loopback invoke URL for the scheduler.
 * - Bun handlers: extension `api.port` `/_functions/:id`
 * - Python / meta.functions: linked `service.port` (or python-only `api.port`)
 *   `/_functions/:id` — no gateway `/_service` prefix (that is proxy-only)
 */
function invokeUrlFor(
  functionId: string,
  meta: MetaLite,
  target: RegistryTarget,
): string {
  const bunPort = meta.api?.language === 'bun' ? meta.api.port : undefined;
  const servicePort =
    meta.service?.port ??
    (meta.api?.language === 'python' ? meta.api.port : undefined);

  if (target === 'bun') {
    const port = bunPort ?? meta.api?.port;
    if (!port) {
      return `http://127.0.0.1:0/_functions/${encodeURIComponent(functionId)}`;
    }
    return `http://127.0.0.1:${port}/_functions/${encodeURIComponent(functionId)}`;
  }

  const port = servicePort ?? bunPort;
  if (!port) {
    return `http://127.0.0.1:0/_functions/${encodeURIComponent(functionId)}`;
  }
  return `http://127.0.0.1:${port}/_functions/${encodeURIComponent(functionId)}`;
}

function scanDir(extensionsDir: string): Array<{
  id: string;
  extensionId: string;
  on: string[];
  invokeUrl: string;
  match?: { path: string; value?: unknown };
  concurrency?: number;
  idempotencyKey?: string;
}> {
  if (!isDirectory(extensionsDir)) return [];
  const out: Array<{
    id: string;
    extensionId: string;
    on: string[];
    invokeUrl: string;
    match?: { path: string; value?: unknown };
    concurrency?: number;
    idempotencyKey?: string;
  }> = [];

  for (const extensionId of readdirSync(extensionsDir).sort()) {
    const root = join(extensionsDir, extensionId);
    if (!isDirectory(root)) continue;
    let meta: MetaLite = {};
    const metaPath = join(root, 'meta.json');
    if (existsSync(metaPath)) {
      try {
        meta = JSON.parse(readFileSync(metaPath, 'utf8')) as MetaLite;
      } catch {
        meta = {};
      }
    }

    const byId = new Map<string, ScannedFn>();

    // meta.functions[] → Python / service twin (ticket 140 dual)
    for (const item of meta.functions ?? []) {
      const id = item.id?.trim();
      if (!id) continue;
      const on = Array.isArray(item.on)
        ? item.on.filter(Boolean)
        : item.on
          ? [item.on]
          : [];
      if (on.length === 0) continue;
      byId.set(id, {
        id,
        on,
        target: 'service',
        ...(item.match ? { match: item.match } : {}),
        ...(item.concurrency !== undefined
          ? { concurrency: item.concurrency }
          : {}),
        ...(item.idempotencyKey ? { idempotencyKey: item.idempotencyKey } : {}),
      });
    }

    // functions/*.ts → Bun API
    const functionsDir = join(root, 'functions');
    if (isDirectory(functionsDir)) {
      for (const name of readdirSync(functionsDir).sort()) {
        if (!name.endsWith('.ts') && !name.endsWith('.js')) continue;
        const sourcePath = join(functionsDir, name);
        try {
          const source = readFileSync(sourcePath, 'utf8');
          const parsed = parseDefineFunctionSource(source, sourcePath);
          if (parsed) {
            byId.set(parsed.id, { ...parsed, target: 'bun' });
          }
        } catch {
          /* skip */
        }
      }
    }

    for (const fn of byId.values()) {
      out.push({
        id: fn.id,
        extensionId,
        on: fn.on,
        invokeUrl: invokeUrlFor(fn.id, meta, fn.target),
        ...(fn.match ? { match: fn.match } : {}),
        ...(fn.concurrency !== undefined
          ? { concurrency: fn.concurrency }
          : {}),
        ...(fn.idempotencyKey ? { idempotencyKey: fn.idempotencyKey } : {}),
      });
    }
  }

  return out;
}

/** Build `AGENT_OS_FUNCTIONS_REGISTRY` JSON for the functions builtin. */
export function buildFunctionsRegistryEnv(
  extensionsDir: string,
): string | undefined {
  const entries = scanDir(extensionsDir);
  if (entries.length === 0) return undefined;
  return JSON.stringify(entries);
}
