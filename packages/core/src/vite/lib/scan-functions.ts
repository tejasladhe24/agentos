import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import type {
  ExtensionFunctionDescriptor,
  ExtensionMetaFunction,
} from './types';

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function normalizeOn(on: string | string[] | undefined): string[] {
  if (!on) return [];
  const list = Array.isArray(on) ? on : [on];
  return list.map((t) => t.trim()).filter(Boolean);
}

/**
 * Extract `defineFunction({ id, on, ... })` options from a TS source file.
 * Lightweight regex parse — authors should keep options as a plain object
 * literal (no spreads) so the scanner can see them.
 */
export function parseDefineFunctionSource(
  source: string,
  sourcePath: string,
): ExtensionFunctionDescriptor | null {
  const match = source.match(/defineFunction\s*\(\s*\{([\s\S]*?)\}\s*,/);
  if (!match?.[1]) return null;
  const block = match[1];

  const idMatch = block.match(/\bid\s*:\s*['"]([^'"]+)['"]/);
  if (!idMatch?.[1]) {
    console.warn(
      `[agentos] functions file missing id string literal: ${sourcePath}`,
    );
    return null;
  }

  let on: string[] = [];
  const onArray = block.match(/\bon\s*:\s*\[([^\]]*)\]/);
  if (onArray?.[1]) {
    on = [...onArray[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]!);
  } else {
    const onSingle = block.match(/\bon\s*:\s*['"]([^'"]+)['"]/);
    if (onSingle?.[1]) on = [onSingle[1]];
  }
  if (on.length === 0) {
    console.warn(`[agentos] functions file missing on topic(s): ${sourcePath}`);
    return null;
  }

  const descriptor: ExtensionFunctionDescriptor = {
    id: idMatch[1].trim(),
    on,
    sourcePath,
  };

  const concurrency = block.match(/\bconcurrency\s*:\s*(\d+)/);
  if (concurrency?.[1]) {
    descriptor.concurrency = Number(concurrency[1]);
  }
  const idem = block.match(/\bidempotencyKey\s*:\s*['"]([^'"]+)['"]/);
  if (idem?.[1]) descriptor.idempotencyKey = idem[1];

  const matchPath = block.match(
    /\bmatch\s*:\s*\{[^}]*\bpath\s*:\s*['"]([^'"]+)['"]/,
  );
  if (matchPath?.[1]) {
    descriptor.match = { path: matchPath[1] };
    const matchValue = block.match(
      /\bmatch\s*:\s*\{[^}]*\bvalue\s*:\s*(['"])(.*?)\1/,
    );
    if (matchValue?.[2] !== undefined) {
      descriptor.match.value = matchValue[2];
    }
  }

  return descriptor;
}

function fromMetaFunctions(
  list: ExtensionMetaFunction[] | undefined,
): ExtensionFunctionDescriptor[] {
  if (!list?.length) return [];
  const out: ExtensionFunctionDescriptor[] = [];
  for (const item of list) {
    const id = item.id?.trim();
    const on = normalizeOn(item.on);
    if (!id || on.length === 0) continue;
    const descriptor: ExtensionFunctionDescriptor = { id, on };
    if (item.match?.path) descriptor.match = item.match;
    if (item.concurrency !== undefined) {
      descriptor.concurrency = item.concurrency;
    }
    if (item.idempotencyKey) {
      descriptor.idempotencyKey = item.idempotencyKey;
    }
    out.push(descriptor);
  }
  return out;
}

/**
 * Discover durable functions under `functions/*.ts` plus `meta.functions[]`.
 * Duplicate ids within one extension throw (fail the build/scan).
 */
export function scanExtensionFunctions(
  rootDir: string,
  metaFunctions: ExtensionMetaFunction[] | undefined,
  extensionId: string,
): ExtensionFunctionDescriptor[] {
  const byId = new Map<string, ExtensionFunctionDescriptor>();

  for (const fn of fromMetaFunctions(metaFunctions)) {
    if (byId.has(fn.id)) {
      throw new Error(
        `[agentos] duplicate function id "${fn.id}" in ${extensionId} meta.json`,
      );
    }
    byId.set(fn.id, fn);
  }

  const functionsDir = join(rootDir, 'functions');
  if (isDirectory(functionsDir)) {
    const files = readdirSync(functionsDir)
      .filter((name) => name.endsWith('.ts') || name.endsWith('.js'))
      .sort();
    for (const name of files) {
      const sourcePath = join(functionsDir, name);
      if (!existsSync(sourcePath) || isDirectory(sourcePath)) continue;
      let source = '';
      try {
        source = readFileSync(sourcePath, 'utf8');
      } catch {
        continue;
      }
      const parsed = parseDefineFunctionSource(source, sourcePath);
      if (!parsed) continue;
      if (byId.has(parsed.id)) {
        throw new Error(
          `[agentos] duplicate function id "${parsed.id}" in extension "${extensionId}"`,
        );
      }
      byId.set(parsed.id, parsed);
    }
  }

  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Fail when the same function id appears on two extensions.
 */
export function assertUniqueFunctionIds(
  extensions: Array<{
    id: string;
    functions?: ExtensionFunctionDescriptor[];
  }>,
): void {
  const seen = new Map<string, string>();
  for (const ext of extensions) {
    for (const fn of ext.functions ?? []) {
      const prev = seen.get(fn.id);
      if (prev && prev !== ext.id) {
        throw new Error(
          `[agentos] duplicate function id "${fn.id}" in extensions "${prev}" and "${ext.id}"`,
        );
      }
      seen.set(fn.id, ext.id);
    }
  }
}
