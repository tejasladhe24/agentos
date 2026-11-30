import type { FunctionDefinition } from './types';

/**
 * Parse `AGENT_OS_FUNCTIONS_REGISTRY` JSON (written by CLI / Vite scan).
 * Invalid entries are skipped with a warning.
 */
export function parseFunctionsRegistry(
  raw: string | undefined,
): FunctionDefinition[] {
  if (!raw?.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      console.warn('[agentos functions] registry must be a JSON array');
      return [];
    }
    const out: FunctionDefinition[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const row = item as Record<string, unknown>;
      const id = typeof row.id === 'string' ? row.id.trim() : '';
      const extensionId =
        typeof row.extensionId === 'string' ? row.extensionId.trim() : '';
      const invokeUrl =
        typeof row.invokeUrl === 'string' ? row.invokeUrl.trim() : '';
      const onRaw = row.on;
      const on = Array.isArray(onRaw)
        ? onRaw.filter(
            (t): t is string => typeof t === 'string' && t.length > 0,
          )
        : typeof onRaw === 'string' && onRaw
          ? [onRaw]
          : [];
      if (!id || !extensionId || !invokeUrl || on.length === 0) {
        console.warn(
          '[agentos functions] skipping invalid registry entry',
          row,
        );
        continue;
      }
      const key = `${extensionId}:${id}`;
      if (seen.has(key)) {
        console.warn(
          `[agentos functions] duplicate function id "${id}" for ${extensionId}`,
        );
        continue;
      }
      seen.add(key);
      const def: FunctionDefinition = {
        id,
        extensionId,
        on,
        invokeUrl,
      };
      if (typeof row.concurrency === 'number') {
        def.concurrency = row.concurrency;
      }
      if (typeof row.idempotencyKey === 'string') {
        def.idempotencyKey = row.idempotencyKey;
      }
      if (
        row.match &&
        typeof row.match === 'object' &&
        !Array.isArray(row.match)
      ) {
        const m = row.match as Record<string, unknown>;
        if (typeof m.path === 'string') {
          def.match = { path: m.path, value: m.value };
        }
      }
      out.push(def);
    }
    return out;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    console.warn(`[agentos functions] failed to parse registry: ${detail}`);
    return [];
  }
}

export function parseDisabledExtensions(raw: string | undefined): Set<string> {
  if (!raw?.trim()) return new Set();
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return new Set(
        parsed.filter(
          (id): id is string => typeof id === 'string' && id.length > 0,
        ),
      );
    }
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const disabled = new Set<string>();
      for (const [id, enabled] of Object.entries(
        parsed as Record<string, unknown>,
      )) {
        if (enabled === false) disabled.add(id);
      }
      return disabled;
    }
  } catch {
    /* ignore */
  }
  return new Set();
}
