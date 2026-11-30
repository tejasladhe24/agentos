import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { enrichExtension } from './enrich-registry';
import {
  assertUniqueFunctionIds,
  scanExtensionFunctions,
} from './scan-functions';
import type {
  AgentFileName,
  ApiLanguage,
  ExtensionKind,
  ExtensionMeta,
  ExtensionMetaApi,
  ExtensionMetaEvents,
  ExtensionMetaFunction,
  ExtensionMetaPermissionAction,
  ExtensionMetaPermissions,
  ExtensionMetaPublic,
  ExtensionMetaRightSheet,
  ExtensionMetaService,
  ExtensionPublicUiRoute,
  ExtensionSettingsEntryMeta,
  ExtensionSettingsSectionMeta,
  PythonServiceKind,
  RegistryModel,
  ScannedExtension,
  ScanExtensionsOptions,
  UiViewName,
} from './types';
import {
  DEFAULT_SERVICE_MOUNT,
  isValidEventTopic,
  isValidPermissionActionId,
  isValidPermissionResourceId,
} from './types';

/** Scan output before Shell-facing enrichment. */
type RawScannedExtension = Omit<
  ScannedExtension,
  'driven' | 'toggleable' | 'uiEntries' | 'agentDescriptors'
>;

const UI_VIEWS: UiViewName[] = [
  'page',
  'sidebar',
  'right-sidebar',
  'right-sheet',
  'widget',
  'settings',
];
const UI_EXTENSIONS = ['.tsx', '.ts', '.jsx', '.js'] as const;

const AGENT_FILES: ReadonlyArray<{ key: AgentFileName; file: string }> = [
  { key: 'tools', file: 'tools.json' },
  { key: 'skills', file: 'skills.ts' },
  { key: 'instructions', file: 'instructions.md' },
];

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function listChildDirs(root: string): string[] {
  if (!isDirectory(root)) return [];
  const entries = readdirSync(root, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort();
}

function findUiFile(uiDir: string, view: UiViewName): string | undefined {
  for (const ext of UI_EXTENSIONS) {
    const candidate = join(uiDir, `${view}${ext}`);
    if (existsSync(candidate) && !isDirectory(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function parsePositiveInt(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 1) {
    return undefined;
  }
  return Math.floor(value);
}

function parseServiceKind(raw: unknown): PythonServiceKind | undefined {
  if (raw === 'worker' || raw === 'http') return raw;
  return undefined;
}

function normalizeMount(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw === '/') {
    return DEFAULT_SERVICE_MOUNT;
  }
  // Drop trailing slash so `/_service/` matches `/_service`
  return raw.length > 1 && raw.endsWith('/') ? raw.slice(0, -1) : raw;
}

function parseMetaApi(raw: unknown): ExtensionMetaApi | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const api = raw as Record<string, unknown>;
  const language = api.language;
  if (language !== 'bun' && language !== 'python') return undefined;
  const port = api.port;
  if (typeof port !== 'number' || !Number.isFinite(port)) return undefined;

  const result: ExtensionMetaApi = {
    language: language as ApiLanguage,
    port,
  };
  if (typeof api.routesDir === 'string') result.routesDir = api.routesDir;
  if (typeof api.root === 'string') result.root = api.root;
  if (typeof api.health === 'string') result.health = api.health;
  const kind = parseServiceKind(api.kind);
  if (kind) result.kind = kind;
  const concurrency = parsePositiveInt(api.concurrency);
  if (concurrency !== undefined) result.concurrency = concurrency;
  const timeoutSeconds = parsePositiveInt(api.timeoutSeconds);
  if (timeoutSeconds !== undefined) result.timeoutSeconds = timeoutSeconds;
  return result;
}

function parseMetaService(raw: unknown): ExtensionMetaService | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const svc = raw as Record<string, unknown>;
  if (typeof svc.root !== 'string' || !svc.root) return undefined;
  const port = svc.port;
  if (typeof port !== 'number' || !Number.isFinite(port)) return undefined;

  const result: ExtensionMetaService = {
    root: svc.root,
    port,
    mount: normalizeMount(svc.mount),
  };
  if (typeof svc.health === 'string') result.health = svc.health;
  const kind = parseServiceKind(svc.kind);
  if (kind) result.kind = kind;
  const concurrency = parsePositiveInt(svc.concurrency);
  if (concurrency !== undefined) result.concurrency = concurrency;
  const timeoutSeconds = parsePositiveInt(svc.timeoutSeconds);
  if (timeoutSeconds !== undefined) result.timeoutSeconds = timeoutSeconds;
  return result;
}

function resolveServiceLink(
  rootDir: string,
  id: string,
  link: {
    root: string;
    port: number;
    health?: string;
    kind?: PythonServiceKind;
    concurrency?: number;
    timeoutSeconds?: number;
    mount?: string;
  },
): NonNullable<ScannedExtension['service']> {
  const resolvedRoot = resolve(rootDir, link.root);
  if (!isDirectory(resolvedRoot)) {
    console.warn(
      `[agentos] python service root missing for ${id}: ${resolvedRoot}`,
    );
  }
  return {
    root: link.root,
    resolvedRoot,
    port: link.port,
    ...(link.health ? { health: link.health } : {}),
    ...(link.kind ? { kind: link.kind } : {}),
    ...(link.concurrency !== undefined
      ? { concurrency: link.concurrency }
      : {}),
    ...(link.timeoutSeconds !== undefined
      ? { timeoutSeconds: link.timeoutSeconds }
      : {}),
    ...(link.mount ? { mount: link.mount } : {}),
  };
}

function parsePublicUiRoute(raw: unknown): ExtensionPublicUiRoute | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const entry = raw as Record<string, unknown>;
  if (typeof entry.path !== 'string' || !entry.path.startsWith('/')) {
    return undefined;
  }
  const view =
    entry.view === 'page' ||
    entry.view === 'sidebar' ||
    entry.view === 'right-sidebar' ||
    entry.view === 'widget'
      ? entry.view
      : 'page';
  return { path: entry.path, view };
}

function parseMetaPublic(raw: unknown): ExtensionMetaPublic | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const result: ExtensionMetaPublic = {};

  if (Array.isArray(obj.ui)) {
    const ui: ExtensionPublicUiRoute[] = [];
    for (const item of obj.ui) {
      const route = parsePublicUiRoute(item);
      if (route) ui.push(route);
    }
    if (ui.length > 0) result.ui = ui;
  }

  if (Array.isArray(obj.apiPrefixes)) {
    const prefixes = obj.apiPrefixes.filter(
      (p): p is string => typeof p === 'string' && p.startsWith('/'),
    );
    if (prefixes.length > 0) result.apiPrefixes = prefixes;
  }

  if (Array.isArray(obj.openApiPrefixes)) {
    const prefixes = obj.openApiPrefixes.filter(
      (p): p is string => typeof p === 'string' && p.startsWith('/'),
    );
    if (prefixes.length > 0) result.openApiPrefixes = prefixes;
  }

  if (!result.ui && !result.apiPrefixes && !result.openApiPrefixes) {
    return undefined;
  }
  return result;
}

function parseStringList(raw: unknown[]): string[] {
  return raw.filter(
    (kw): kw is string => typeof kw === 'string' && kw.trim().length > 0,
  );
}

function parseSettingsEntries(
  raw: unknown,
): ExtensionSettingsEntryMeta[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const entries: ExtensionSettingsEntryMeta[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.id !== 'string' || !obj.id.trim()) continue;
    if (typeof obj.label !== 'string' || !obj.label.trim()) continue;
    const entry: ExtensionSettingsEntryMeta = {
      id: obj.id.trim(),
      label: obj.label.trim(),
    };
    if (typeof obj.hint === 'string' && obj.hint.trim()) {
      entry.hint = obj.hint.trim();
    }
    if (Array.isArray(obj.keywords)) {
      const keywords = parseStringList(obj.keywords);
      if (keywords.length > 0) entry.keywords = keywords;
    }
    if (obj.adminOnly === true) entry.adminOnly = true;
    entries.push(entry);
  }
  return entries.length > 0 ? entries : undefined;
}

function parseMetaSettings(
  raw: unknown,
): ExtensionSettingsSectionMeta[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const sections: ExtensionSettingsSectionMeta[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.id !== 'string' || !obj.id.trim()) continue;
    if (typeof obj.label !== 'string' || !obj.label.trim()) continue;
    const entry: ExtensionSettingsSectionMeta = {
      id: obj.id.trim(),
      label: obj.label.trim(),
    };
    if (typeof obj.description === 'string' && obj.description.trim()) {
      entry.description = obj.description.trim();
    }
    if (typeof obj.icon === 'string' && obj.icon.trim()) {
      entry.icon = obj.icon.trim();
    }
    if (typeof obj.group === 'string' && obj.group.trim()) {
      entry.group = obj.group.trim();
    }
    if (Array.isArray(obj.keywords)) {
      const keywords = parseStringList(obj.keywords);
      if (keywords.length > 0) entry.keywords = keywords;
    }
    const entries = parseSettingsEntries(obj.entries);
    if (entries) entry.entries = entries;
    if (obj.adminOnly === true) entry.adminOnly = true;
    if (
      obj.scope === 'personal' ||
      obj.scope === 'org' ||
      obj.scope === 'deployment'
    ) {
      entry.scope = obj.scope;
    }
    if (
      typeof obj.capability === 'string' &&
      [
        'members',
        'integrations',
        'storage',
        'retention',
        'sso',
        'roles',
      ].includes(obj.capability)
    ) {
      entry.capability =
        obj.capability as ExtensionSettingsSectionMeta['capability'];
    }
    sections.push(entry);
  }
  return sections.length > 0 ? sections : undefined;
}

function parseMetaRightSheet(
  raw: unknown,
): ExtensionMetaRightSheet | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const result: ExtensionMetaRightSheet = {};
  if (typeof obj.label === 'string' && obj.label.trim()) {
    result.label = obj.label.trim();
  }
  if (typeof obj.description === 'string' && obj.description.trim()) {
    result.description = obj.description.trim();
  }
  if (typeof obj.icon === 'string' && obj.icon.trim()) {
    result.icon = obj.icon.trim();
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * Parse `meta.json` `events`. Invalid topics are dropped with a warning, and
 * `publishes` outside `<extId>.` are rejected so one extension cannot forge
 * another's namespace.
 */
function parseMetaEvents(
  raw: unknown,
  extensionId: string,
  metaPath: string,
): ExtensionMetaEvents | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const collect = (value: unknown, kind: 'publishes' | 'subscribes') => {
    if (!Array.isArray(value)) return [];
    const topics: string[] = [];
    for (const item of value) {
      if (typeof item !== 'string') continue;
      const topic = item.trim();
      if (!isValidEventTopic(topic)) {
        console.warn(
          `[agentos] ignoring invalid event topic "${topic}" in ${metaPath} (events.${kind})`,
        );
        continue;
      }
      if (kind === 'publishes' && !topic.startsWith(`${extensionId}.`)) {
        console.warn(
          `[agentos] ignoring events.publishes "${topic}" in ${metaPath}: topics must start with "${extensionId}."`,
        );
        continue;
      }
      if (!topics.includes(topic)) topics.push(topic);
    }
    return topics;
  };
  const publishes = collect(obj.publishes, 'publishes');
  const subscribes = collect(obj.subscribes, 'subscribes');
  if (publishes.length === 0 && subscribes.length === 0) return undefined;
  return {
    ...(publishes.length > 0 ? { publishes } : {}),
    ...(subscribes.length > 0 ? { subscribes } : {}),
  };
}

/** `meta.json` `dependsOn`: unique, non-empty ids, never the extension itself. */
function parseDependsOn(
  raw: unknown,
  extensionId: string,
): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const ids: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const id = item.trim();
    if (!id || id === extensionId || ids.includes(id)) continue;
    ids.push(id);
  }
  return ids.length > 0 ? ids : undefined;
}

/**
 * Parse `meta.json` `permissions`. Invalid resource/action ids drop the whole
 * block (warn); duplicate action ids keep the first.
 */
function parseMetaPermissions(
  raw: unknown,
  metaPath: string,
): ExtensionMetaPermissions | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.resource !== 'string' || typeof obj.label !== 'string') {
    console.warn(
      `[agentos] ignoring permissions in ${metaPath}: resource and label must be strings`,
    );
    return undefined;
  }
  const resource = obj.resource.trim();
  const label = obj.label.trim();
  if (!isValidPermissionResourceId(resource)) {
    console.warn(
      `[agentos] ignoring permissions in ${metaPath}: invalid resource "${resource}"`,
    );
    return undefined;
  }
  if (!label) {
    console.warn(
      `[agentos] ignoring permissions in ${metaPath}: label must be non-empty`,
    );
    return undefined;
  }
  if (!Array.isArray(obj.actions) || obj.actions.length === 0) {
    console.warn(
      `[agentos] ignoring permissions in ${metaPath}: actions must be a non-empty array`,
    );
    return undefined;
  }
  const actions: ExtensionMetaPermissionAction[] = [];
  const seen = new Set<string>();
  for (const item of obj.actions) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      console.warn(
        `[agentos] ignoring invalid permissions.actions entry in ${metaPath}`,
      );
      continue;
    }
    const entry = item as Record<string, unknown>;
    if (typeof entry.id !== 'string' || typeof entry.label !== 'string') {
      console.warn(
        `[agentos] ignoring permissions.actions entry without string id/label in ${metaPath}`,
      );
      continue;
    }
    const id = entry.id.trim();
    const actionLabel = entry.label.trim();
    if (!isValidPermissionActionId(id)) {
      console.warn(
        `[agentos] ignoring invalid permission action "${id}" in ${metaPath}`,
      );
      continue;
    }
    if (!actionLabel) {
      console.warn(
        `[agentos] ignoring permission action "${id}" with empty label in ${metaPath}`,
      );
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    actions.push({ id, label: actionLabel });
  }
  if (actions.length === 0) {
    console.warn(
      `[agentos] ignoring permissions in ${metaPath}: no valid actions`,
    );
    return undefined;
  }
  return { resource, label, actions };
}

function parseMetaFunctions(raw: unknown): ExtensionMetaFunction[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: ExtensionMetaFunction[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.id !== 'string' || !obj.id.trim()) continue;
    const on =
      typeof obj.on === 'string'
        ? obj.on
        : Array.isArray(obj.on)
          ? obj.on.filter((t): t is string => typeof t === 'string')
          : undefined;
    if (!on || (Array.isArray(on) && on.length === 0)) continue;
    const entry: ExtensionMetaFunction = { id: obj.id.trim(), on };
    if (typeof obj.concurrency === 'number') {
      entry.concurrency = obj.concurrency;
    }
    if (typeof obj.idempotencyKey === 'string') {
      entry.idempotencyKey = obj.idempotencyKey;
    }
    if (
      obj.match &&
      typeof obj.match === 'object' &&
      !Array.isArray(obj.match)
    ) {
      const m = obj.match as Record<string, unknown>;
      if (typeof m.path === 'string') {
        entry.match = { path: m.path, value: m.value };
      }
    }
    out.push(entry);
  }
  return out.length > 0 ? out : undefined;
}

function readMeta(
  metaPath: string,
  extensionId: string,
): ExtensionMeta | undefined {
  try {
    const text = readFileSync(metaPath, 'utf8');
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object') {
      console.warn(`[agentos] invalid meta.json (not an object): ${metaPath}`);
      return undefined;
    }
    const obj = parsed as Record<string, unknown>;
    const meta: ExtensionMeta = {};
    if (typeof obj.name === 'string') meta.name = obj.name;
    if (typeof obj.icon === 'string' && obj.icon.trim()) {
      meta.icon = obj.icon.trim();
    }
    if (
      obj.activityBarSection === 'primary' ||
      obj.activityBarSection === 'secondary'
    ) {
      meta.activityBarSection = obj.activityBarSection;
    }
    const api = parseMetaApi(obj.api);
    if (api) meta.api = api;
    const service = parseMetaService(obj.service);
    if (service) meta.service = service;
    const pub = parseMetaPublic(obj.public);
    if (pub) meta.public = pub;
    const settings = parseMetaSettings(obj.settings);
    if (settings) meta.settings = settings;
    const rightSheet = parseMetaRightSheet(obj.rightSheet);
    if (rightSheet) meta.rightSheet = rightSheet;
    const events = parseMetaEvents(obj.events, extensionId, metaPath);
    if (events) meta.events = events;
    const dependsOn = parseDependsOn(obj.dependsOn, extensionId);
    if (dependsOn) meta.dependsOn = dependsOn;
    const permissions = parseMetaPermissions(obj.permissions, metaPath);
    if (permissions) meta.permissions = permissions;
    const functions = parseMetaFunctions(obj.functions);
    if (functions) meta.functions = functions;
    return meta;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    console.warn(`[agentos] failed to read meta.json: ${metaPath} (${detail})`);
    return undefined;
  }
}

function scanOneExtension(
  id: string,
  rootDir: string,
  kind: ExtensionKind,
): RawScannedExtension {
  const metaPath = join(rootDir, 'meta.json');
  const hasMeta = existsSync(metaPath) && !isDirectory(metaPath);
  const meta = hasMeta ? (readMeta(metaPath, id) ?? {}) : {};

  const ui: ScannedExtension['ui'] = {};
  const uiDir = join(rootDir, 'ui');
  if (isDirectory(uiDir)) {
    for (const view of UI_VIEWS) {
      const path = findUiFile(uiDir, view);
      if (path) ui[view] = path;
    }
  }

  const agent: ScannedExtension['agent'] = {};
  const agentDir = join(rootDir, 'agent');
  if (isDirectory(agentDir)) {
    for (const { key, file } of AGENT_FILES) {
      const path = join(agentDir, file);
      if (existsSync(path) && !isDirectory(path)) {
        agent[key] = path;
      }
    }
  }

  const routesDirName = meta.api?.routesDir ?? 'api/routes';
  const apiRoutesDir = join(rootDir, routesDirName);
  const hasApiRoutes = isDirectory(apiRoutesDir);

  const functions = scanExtensionFunctions(rootDir, meta.functions, id);

  const extension: RawScannedExtension = {
    id,
    kind,
    rootDir,
    name: meta.name ?? id,
    meta,
    ui,
    agent,
    functions,
  };

  if (hasMeta) extension.metaPath = metaPath;
  if (hasApiRoutes) extension.apiRoutesDir = apiRoutesDir;

  if (meta.api?.language === 'python' && meta.api.root) {
    if (meta.service) {
      console.warn(
        `[agentos] ${id}: meta.service ignored when api.language is python — use api.root`,
      );
    }
    extension.service = resolveServiceLink(rootDir, id, {
      root: meta.api.root,
      port: meta.api.port,
      ...(meta.api.health ? { health: meta.api.health } : {}),
      ...(meta.api.kind ? { kind: meta.api.kind } : {}),
      ...(meta.api.concurrency !== undefined
        ? { concurrency: meta.api.concurrency }
        : {}),
      ...(meta.api.timeoutSeconds !== undefined
        ? { timeoutSeconds: meta.api.timeoutSeconds }
        : {}),
    });
  } else if (meta.api?.language === 'bun' && meta.service) {
    if (meta.service.port === meta.api.port) {
      console.warn(
        `[agentos] ${id}: service.port collides with api.port (${meta.api.port})`,
      );
    }
    extension.service = resolveServiceLink(rootDir, id, meta.service);
  }

  return extension;
}

function scanRoot(root: string, kind: ExtensionKind): RawScannedExtension[] {
  return listChildDirs(root).map((id) =>
    scanOneExtension(id, join(root, id), kind),
  );
}

/**
 * Discover extensions under customer `extensions/` and platform `builtins/`.
 */
export function scanExtensions(options: ScanExtensionsOptions): RegistryModel {
  const customer = scanRoot(options.extensionsDir, 'customer');
  const builtins = scanRoot(options.builtinsDir, 'builtin');

  const byId = new Map<string, RawScannedExtension>();
  // Builtins first so customer ids with the same name do not overwrite platform.
  for (const ext of builtins) byId.set(ext.id, ext);
  for (const ext of customer) {
    if (byId.has(ext.id)) {
      console.warn(
        `[agentos] customer extension id "${ext.id}" conflicts with a builtin; keeping builtin`,
      );
      continue;
    }
    byId.set(ext.id, ext);
  }

  const extensions = [...byId.values()]
    .map((ext) => enrichExtension(ext))
    .sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'builtin' ? -1 : 1;
      return a.id.localeCompare(b.id);
    });

  assertUniqueFunctionIds(extensions);

  return {
    extensions,
    scannedAt: Date.now(),
  };
}
