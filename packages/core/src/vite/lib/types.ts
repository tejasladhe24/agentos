/** Builtin vs customer extension (matches Shell / virtual:agentos-registry). */
export type ExtensionKind = 'builtin' | 'customer';

/** API language from meta.json. */
export type ApiLanguage = 'bun' | 'python';

/**
 * Python process role from `meta.json` `api.kind`.
 * - `http` (default) — request/response FastAPI
 * - `worker` — long jobs (crawl, etc.) with concurrency/timeout env
 */
export type PythonServiceKind = 'http' | 'worker';

/** Parsed `meta.json` api block. */
export type ExtensionMetaApi = {
  language: ApiLanguage;
  port: number;
  routesDir?: string;
  /** Python service root, relative to the extension directory. */
  root?: string;
  health?: string;
  /** Python only; omitted / unknown → `http`. */
  kind?: PythonServiceKind;
  /** Max overlapping worker jobs (worker kind). */
  concurrency?: number;
  /** Per-job timeout in seconds (worker kind). */
  timeoutSeconds?: number;
};

/**
 * Linked Python service when the extension also has a Bun `api` (ticket 83).
 * Python-only extensions keep using `api.language: "python"` instead.
 */
export type ExtensionMetaService = {
  /** Service root relative to the extension directory. */
  root: string;
  port: number;
  health?: string;
  /** Omitted / unknown → `http`. */
  kind?: PythonServiceKind;
  concurrency?: number;
  timeoutSeconds?: number;
  /**
   * Gateway path prefix under `/api/ext/:id` that routes to this service.
   * Default `/_service`. Forwarded upstream with the prefix stripped.
   */
  mount?: string;
};

/** Default gateway mount for a dual Bun+Python `service` block. */
export const DEFAULT_SERVICE_MOUNT = '/_service';

/** Activity Bar vertical region (`meta.json` `activityBarSection`). */
export type ActivityBarSection = 'primary' | 'secondary';

export type UiViewName =
  'page' | 'sidebar' | 'right-sidebar' | 'right-sheet' | 'widget' | 'settings';
export type AgentFileName = 'tools' | 'skills' | 'instructions';

/**
 * One individual setting inside a settings section (`meta.json`
 * `settings[].entries`). Powers Settings search: users can find and jump to
 * a specific setting, not just the broader section.
 *
 * The extension UI should mark the matching element with
 * `data-setting-entry="<id>"` so the Shell can scroll to it.
 */
export type ExtensionSettingsEntryMeta = {
  /** Entry id unique within the section (e.g. `"display-name"`). */
  id: string;
  /** Display label shown in search results. */
  label: string;
  /** Plain-text search hint (synonyms / what the setting does). */
  hint?: string;
  /** Optional extra search keywords. */
  keywords?: string[];
  /** Hidden from Settings search for non-admins (`admin` / `org_admin` only). */
  adminOnly?: boolean;
};

/** One settings sidebar entry declared in `meta.json` `settings`. */
export type ExtensionSettingsSectionMeta = {
  /** Section id unique within the extension (e.g. `"profile"`, `"files"`). */
  id: string;
  /** Display label in the Settings sidebar. */
  label: string;
  /** Optional subtitle shown in the Settings header. */
  description?: string;
  /** Optional Phosphor icon basename (defaults to extension icon). */
  icon?: string;
  /** Optional sidebar group name (e.g. `"Account"`, `"Workspace"`). */
  group?: string;
  /** Optional extra search keywords. */
  keywords?: string[];
  /** Individual settings inside this section, searchable from the sidebar. */
  entries?: ExtensionSettingsEntryMeta[];
  /** Whole section hidden from the Settings sidebar for non-admins. */
  adminOnly?: boolean;
  /** Visibility scope (ticket 121). Defaults inferred from adminOnly. */
  scope?: 'personal' | 'org' | 'deployment';
  /** Org-settings capability required when scope is `org`. */
  capability?:
    'members' | 'integrations' | 'storage' | 'retention' | 'sso' | 'roles';
};

/** One public SPA UI entry from `meta.json` `public.ui`. */
export type ExtensionPublicUiRoute = {
  /** SPA pathname (exact) or prefix ending in `/*` (e.g. `/p/demo/*`). */
  path: string;
  /** Extension view to iframe; defaults to `page`. */
  view: UiViewName;
};

/**
 * Unauthenticated portal surface from `meta.json` `public`.
 * Declaring this flips the Bun API to default-deny (session or public token).
 */
export type ExtensionMetaPublic = {
  ui?: ExtensionPublicUiRoute[];
  /** Upstream path prefixes (after `/api/ext/:id`) that accept public tokens. */
  apiPrefixes?: string[];
  /**
   * Upstream path prefixes that skip session and public-token gates
   * (OAuth callbacks / inbound webhooks — ticket 78). Pass into
   * `createApp({ openApiPrefixes })`.
   */
  openApiPrefixes?: string[];
};

/**
 * Optional `meta.json` `rightSheet` block for `ui/right-sheet.tsx`.
 * Drives the TopBar trigger tooltip/icon and the Sheet header; missing fields
 * fall back to the extension `name` and `meta.icon`.
 */
export type ExtensionMetaRightSheet = {
  label?: string;
  description?: string;
  /** Phosphor icon basename (`"Bell"` → `BellIcon`). */
  icon?: string;
};

/**
 * Event-bus declarations from `meta.json` `events`. The Shell rejects
 * `HostAPI.events` publishes/subscribes for topics an extension did not
 * declare. Topics are namespaced `<extId>.<event>`; `publishes` must live in
 * the extension's own namespace, `subscribes` may name any topic (including
 * platform topics such as `email.received`).
 */
export type ExtensionMetaEvents = {
  publishes?: string[];
  subscribes?: string[];
};

/** Same shape the events builtin enforces (`^[a-z0-9][a-z0-9._-]*$`, ≤128). */
export const EVENT_TOPIC_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;
export const MAX_EVENT_TOPIC_LENGTH = 128;

export function isValidEventTopic(topic: string): boolean {
  return (
    topic.length > 0 &&
    topic.length <= MAX_EVENT_TOPIC_LENGTH &&
    EVENT_TOPIC_PATTERN.test(topic)
  );
}

/**
 * Permission resource id from `meta.json` `permissions.resource`
 * (`files`, `auth`, `secrets`, …). No dots — the resource is the left segment
 * of `<resource>.<action>`.
 */
export const PERMISSION_RESOURCE_PATTERN = /^[a-z][a-z0-9_]*$/;

/**
 * Permission action id. Single segment (`read`) or dotted when the historical
 * grant has more than two parts (`roles.manage` → `auth.roles.manage`).
 */
export const PERMISSION_ACTION_PATTERN =
  /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/;

export function isValidPermissionResourceId(id: string): boolean {
  return id.length > 0 && PERMISSION_RESOURCE_PATTERN.test(id);
}

export function isValidPermissionActionId(id: string): boolean {
  return id.length > 0 && PERMISSION_ACTION_PATTERN.test(id);
}

/** One action under a permission resource (`meta.json` `permissions.actions[]`). */
export type ExtensionMetaPermissionAction = {
  id: string;
  label: string;
};

/**
 * Extension-declared permission catalog (`meta.json` `permissions`).
 * Effective grant ids are `<resource>.<action>` (e.g. `files.read`).
 */
export type ExtensionMetaPermissions = {
  resource: string;
  label: string;
  actions: ExtensionMetaPermissionAction[];
};

/** Parsed `meta.json` (tolerant subset). */
export type ExtensionMeta = {
  name?: string;
  /**
   * Phosphor icon export basename for Shell chrome (Activity Bar, manager).
   * Example: `"Users"` → `UsersIcon`. Unknown values fall back to Cube.
   */
  icon?: string;
  /**
   * Activity Bar section. `secondary` is builtins-only; customers are coerced
   * to `primary` when the registry is applied to the Shell.
   */
  activityBarSection?: ActivityBarSection;
  api?: ExtensionMetaApi;
  /**
   * Optional service link alongside a Bun `api` (dual upstream).
   * Services are language-agnostic HTTP processes under `services/`;
   * the CLI auto-starts Python today. Ignored when `api.language === "python"`
   * (use `api.root` instead).
   */
  service?: ExtensionMetaService;
  /** Public (unauthenticated) UI paths and/or API prefixes. */
  public?: ExtensionMetaPublic;
  /** Optional settings sidebar sections backed by `ui/settings.tsx`. */
  settings?: ExtensionSettingsSectionMeta[];
  /** Optional global right sheet metadata (`ui/right-sheet.tsx`). */
  rightSheet?: ExtensionMetaRightSheet;
  /** Event-bus topics this extension's UI may publish / subscribe to. */
  events?: ExtensionMetaEvents;
  /**
   * Other extension ids this UI may call by absolute `/api/ext/<id>/…` path
   * through `host.api.fetch`. Everything else is rejected by the Shell.
   */
  dependsOn?: string[];
  /**
   * Permission resource + actions this extension owns (ticket 156).
   * Effective ids: `<resource>.<action>`.
   */
  permissions?: ExtensionMetaPermissions;
  /**
   * Durable functions declared for Python services (ticket 140).
   * Bun extensions prefer `functions/*.ts` default exports; both merge.
   */
  functions?: ExtensionMetaFunction[];
};

/** One durable function declaration (`meta.json` `functions[]` or scanned TS). */
export type ExtensionMetaFunction = {
  id: string;
  on: string | string[];
  match?: { path: string; value?: unknown };
  concurrency?: number;
  idempotencyKey?: string;
};

/**
 * Tool descriptor from `agent/tools.json`.
 * Shape is extension-defined; registry keeps parsed JSON objects.
 */
export type ToolDescriptor = Record<string, unknown>;

/** Parsed agent contributions for Shell / Cmd+K / agent plane. */
export type AgentDescriptors = {
  /** Parsed entries from `tools.json` (empty when missing/invalid). */
  tools: ToolDescriptor[];
  /**
   * Skill ids from `skills.ts` (`export const skills = [...]`).
   * Filled when the virtual module statically imports the skills file.
   */
  skills: string[];
};

/** One discovered extension after a filesystem scan + enrichment. */
export type ScannedExtension = {
  id: string;
  kind: ExtensionKind;
  /**
   * Driving platform extensions (all builtins per builtins.md).
   * Agent plane rejects disable when true (ticket 14).
   */
  driven: boolean;
  /** Customer extensions only; builtins are locked. */
  toggleable: boolean;
  /** Absolute path to the extension root. */
  rootDir: string;
  /** Display name from meta.json, falling back to folder id. */
  name: string;
  /** Absolute path to meta.json when present. */
  metaPath?: string;
  meta: ExtensionMeta;
  /** Absolute paths to discovered UI entry files. */
  ui: Partial<Record<UiViewName, string>>;
  /**
   * Iframe / Shell URLs for discovered views.
   * Convention: `/__agentos/ext/<id>/<view>.html` (served by ticket 12).
   */
  uiEntries: Partial<Record<UiViewName, string>>;
  /** Absolute paths to discovered agent declaration files. */
  agent: Partial<Record<AgentFileName, string>>;
  /** Parsed tools + skills for Shell consumption. */
  agentDescriptors: AgentDescriptors;
  /** Absolute path to `api/routes` when present. */
  apiRoutesDir?: string;
  /**
   * Resolved Python service link from `meta.api` (python-only) or
   * `meta.service` (dual Bun + Python).
   */
  service?: {
    root: string;
    resolvedRoot: string;
    port: number;
    health?: string;
    kind?: PythonServiceKind;
    concurrency?: number;
    timeoutSeconds?: number;
    /** Gateway mount; set for dual `meta.service` (default `/_service`). */
    mount?: string;
  };
  /**
   * Durable functions discovered from `functions/*.ts` and/or
   * `meta.json` `functions[]` (ticket 140).
   */
  functions?: ExtensionFunctionDescriptor[];
};

/** Registry entry for a durable function (scheduler + virtual module). */
export type ExtensionFunctionDescriptor = {
  id: string;
  on: string[];
  match?: { path: string; value?: unknown };
  concurrency?: number;
  idempotencyKey?: string;
  /** Absolute path to the TS module when scanned from disk. */
  sourcePath?: string;
};

/** In-memory registry model produced by the scanner + enrichment. */
export type RegistryModel = {
  extensions: ScannedExtension[];
  scannedAt: number;
};

/** Options for {@link scanExtensions}. */
export type ScanExtensionsOptions = {
  /** Absolute path to customer extensions root (e.g. `<viteRoot>/extensions`). */
  extensionsDir: string;
  /** Absolute path to builtin extensions root (`packages/core/builtins`). */
  builtinsDir: string;
};

/** Options for the `agentos()` Vite plugin. */
export type AgentosPluginOptions = {
  /**
   * Customer extensions directory, relative to Vite `root`.
   * @default 'extensions'
   */
  extensionsDir?: string;
  /**
   * Absolute path to builtins. Defaults to `@agentos/core` package `builtins/`.
   */
  builtinsDir?: string;
};
