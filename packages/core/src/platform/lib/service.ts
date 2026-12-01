/**
 * Platform control-plane rules: clients, projects, capability profiles, BYO
 * database references, and default environments (tickets 181, 194).
 *
 * Results are plain values (never thrown) so the HTTP layer maps them to
 * responses. Connection strings go to the vault and never come back out.
 */

import {
  applyCapabilityPatch,
  defaultCapabilityProfile,
  effectiveCapabilities,
  type EffectiveCapabilities,
} from './capabilities';
import {
  BUILTIN_POOLS,
  DEFAULT_ENVIRONMENT_SLUGS,
  ENVIRONMENT_STATUSES,
  MAX_NAME_LENGTH,
  MAX_SLUG_LENGTH,
  PLAN_TIERS,
} from './constants';
import type {
  BuiltinPool,
  CapabilityProfile,
  Client,
  EnvironmentStatus,
  PlanTier,
  PlatformStore,
  Project,
  ProjectDatabase,
  ProjectEnvironment,
  ProjectRepo,
} from './types';
import { VaultUnavailableError, type ConnectionVault } from './vault';
import {
  checkHttpsUrl,
  checkPostgresUrl,
  isValidSlug,
  optionalString,
  requiredString,
  slugify,
  type Parsed,
} from './validation';

export type PlatformError = {
  ok: false;
  status: number;
  code: string;
  message: string;
};

export type PlatformResult<T> = { ok: true; value: T } | PlatformError;

function fail(status: number, code: string, message: string): PlatformError {
  return { ok: false, status, code, message };
}

function ok<T>(value: T): PlatformResult<T> {
  return { ok: true, value };
}

function oneOf<T extends readonly string[]>(
  value: unknown,
  allowed: T,
): value is T[number] {
  return (
    typeof value === 'string' && (allowed as readonly string[]).includes(value)
  );
}

function envRank(slug: string): number {
  const index = (DEFAULT_ENVIRONMENT_SLUGS as readonly string[]).indexOf(slug);
  return index === -1 ? DEFAULT_ENVIRONMENT_SLUGS.length : index;
}

export type PlatformServiceDeps = {
  store: PlatformStore;
  vault: ConnectionVault;
  now?: () => string;
  newId?: () => string;
};

export function createPlatformService(deps: PlatformServiceDeps) {
  const { store, vault } = deps;
  const now = deps.now ?? (() => new Date().toISOString());
  const newId = deps.newId ?? (() => crypto.randomUUID());

  /** Validate a BYO database URL and store it encrypted. */
  async function storeDatabase(
    projectId: string,
    raw: unknown,
  ): Promise<PlatformResult<{ connectionRef: string; hostHint: string }>> {
    const check = checkPostgresUrl(raw);
    if (!check.ok) return fail(400, 'invalid_database_url', check.message);
    try {
      const connectionRef = await vault.store({
        projectId,
        connectionString: check.value,
      });
      return ok({ connectionRef, hostHint: check.hostHint });
    } catch (err) {
      if (err instanceof VaultUnavailableError) {
        return fail(503, 'vault_unavailable', err.message);
      }
      throw err;
    }
  }

  function parseRepo(raw: unknown): Parsed<ProjectRepo | undefined> {
    if (raw === undefined || raw === null)
      return { ok: true, value: undefined };
    if (typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, message: 'repo must be an object' };
    }
    const body = raw as Record<string, unknown>;
    const provider = optionalString(body, 'provider', 64);
    if (!provider.ok) return provider;
    const defaultBranch = optionalString(body, 'defaultBranch', 255);
    if (!defaultBranch.ok) return defaultBranch;
    const url = optionalString(body, 'url', 2048);
    if (!url.ok) return url;
    let checkedUrl: string | undefined;
    if (url.value !== undefined) {
      const check = checkHttpsUrl(url.value, 'repo.url');
      if (!check.ok) return check;
      checkedUrl = check.value;
    }
    const repo: ProjectRepo = {
      ...(provider.value ? { provider: provider.value } : {}),
      ...(checkedUrl ? { url: checkedUrl } : {}),
      ...(defaultBranch.value ? { defaultBranch: defaultBranch.value } : {}),
    };
    return { ok: true, value: Object.keys(repo).length ? repo : undefined };
  }

  async function findProject(
    projectId: string,
  ): Promise<PlatformResult<Project>> {
    const project = await store.projects.get(projectId);
    if (!project) return fail(404, 'project_not_found', 'project not found');
    return ok(project);
  }

  async function findEnvironment(
    projectId: string,
    slug: string,
  ): Promise<PlatformResult<ProjectEnvironment>> {
    const [env] = await store.environments.list({ projectId, slug });
    if (!env)
      return fail(404, 'environment_not_found', 'environment not found');
    return ok(env);
  }

  /** Idempotently provision the three default environments (ticket 194). */
  async function ensureDefaultEnvironments(projectId: string): Promise<void> {
    const existing = await store.environments.list({ projectId });
    const have = new Set(existing.map((env) => env.slug));
    const at = now();
    for (const slug of DEFAULT_ENVIRONMENT_SLUGS) {
      if (have.has(slug)) continue;
      await store.environments.insert({
        id: newId(),
        projectId,
        slug,
        isDefault: true,
        status: 'idle',
        createdAt: at,
        updatedAt: at,
      });
    }
  }

  return {
    // ---- clients -------------------------------------------------------

    async listClients(
      opts: { includeArchived?: boolean } = {},
    ): Promise<Client[]> {
      const clients = await store.clients.list();
      return clients
        .filter((c) => opts.includeArchived || !c.archived)
        .sort((a, b) => a.name.localeCompare(b.name));
    },

    async getClient(clientId: string): Promise<PlatformResult<Client>> {
      const client = await store.clients.get(clientId);
      if (!client) return fail(404, 'client_not_found', 'client not found');
      return ok(client);
    },

    async createClient(
      body: Record<string, unknown>,
    ): Promise<PlatformResult<Client>> {
      const name = requiredString(body, 'name', MAX_NAME_LENGTH);
      if (!name.ok) return fail(400, 'invalid_name', name.message);

      const slugInput = optionalString(body, 'slug', MAX_SLUG_LENGTH);
      if (!slugInput.ok) return fail(400, 'invalid_slug', slugInput.message);
      const slug = slugInput.value ?? slugify(name.value);
      if (!isValidSlug(slug)) {
        return fail(
          400,
          'invalid_slug',
          'slug must be lowercase letters, digits, and hyphens (1–63 chars)',
        );
      }

      const planTier: unknown = body.planTier ?? 'payg';
      if (!oneOf(planTier, PLAN_TIERS)) {
        return fail(
          400,
          'invalid_plan_tier',
          `planTier must be one of: ${PLAN_TIERS.join(', ')}`,
        );
      }
      const builtinPool: unknown = body.builtinPool ?? 'shared';
      if (!oneOf(builtinPool, BUILTIN_POOLS)) {
        return fail(
          400,
          'invalid_builtin_pool',
          `builtinPool must be one of: ${BUILTIN_POOLS.join(', ')}`,
        );
      }

      const existing = await store.clients.list();
      if (existing.some((c) => c.slug === slug)) {
        return fail(
          409,
          'client_slug_taken',
          `client slug already used: ${slug}`,
        );
      }

      const at = now();
      const client: Client = {
        id: newId(),
        name: name.value,
        slug,
        planTier,
        builtinPool,
        orgIds: [],
        createdAt: at,
        updatedAt: at,
      };
      await store.clients.insert(client);
      return ok(client);
    },

    async updateClient(
      clientId: string,
      body: Record<string, unknown>,
    ): Promise<PlatformResult<Client>> {
      const prev = await store.clients.get(clientId);
      if (!prev) return fail(404, 'client_not_found', 'client not found');

      const patch: Partial<
        Pick<Client, 'name' | 'planTier' | 'builtinPool' | 'archived'>
      > = {};
      if (body.name !== undefined) {
        const name = requiredString(body, 'name', MAX_NAME_LENGTH);
        if (!name.ok) return fail(400, 'invalid_name', name.message);
        patch.name = name.value;
      }
      if (body.planTier !== undefined) {
        if (!oneOf(body.planTier, PLAN_TIERS)) {
          return fail(
            400,
            'invalid_plan_tier',
            `planTier must be one of: ${PLAN_TIERS.join(', ')}`,
          );
        }
        patch.planTier = body.planTier as PlanTier;
      }
      if (body.builtinPool !== undefined) {
        if (!oneOf(body.builtinPool, BUILTIN_POOLS)) {
          return fail(
            400,
            'invalid_builtin_pool',
            `builtinPool must be one of: ${BUILTIN_POOLS.join(', ')}`,
          );
        }
        patch.builtinPool = body.builtinPool as BuiltinPool;
      }
      if (body.archived !== undefined) {
        if (typeof body.archived !== 'boolean') {
          return fail(400, 'invalid_archived', 'archived must be a boolean');
        }
        patch.archived = body.archived;
      }

      const next: Client = { ...prev, ...patch, updatedAt: now() };
      await store.clients.update(next);
      return ok(next);
    },

    // ---- projects ------------------------------------------------------

    async listClientProjects(
      clientId: string,
      opts: { includeArchived?: boolean } = {},
    ): Promise<PlatformResult<Project[]>> {
      const client = await store.clients.get(clientId);
      if (!client) return fail(404, 'client_not_found', 'client not found');
      const projects = await store.projects.list({ clientId });
      return ok(
        projects
          .filter((p) => opts.includeArchived || !p.archived)
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
    },

    /**
     * Create a project under a client. `databaseUrl` is required (BYO
     * database). Capabilities default to all optional on. Default
     * environments are provisioned.
     */
    async createProject(
      clientId: string,
      body: Record<string, unknown>,
    ): Promise<PlatformResult<Project>> {
      const client = await store.clients.get(clientId);
      if (!client || client.archived) {
        return fail(404, 'client_not_found', 'client not found');
      }

      const name = requiredString(body, 'name', MAX_NAME_LENGTH);
      if (!name.ok) return fail(400, 'invalid_name', name.message);
      const slugInput = optionalString(body, 'slug', MAX_SLUG_LENGTH);
      if (!slugInput.ok) return fail(400, 'invalid_slug', slugInput.message);
      const slug = slugInput.value ?? slugify(name.value);
      if (!isValidSlug(slug)) {
        return fail(
          400,
          'invalid_slug',
          'slug must be lowercase letters, digits, and hyphens (1–63 chars)',
        );
      }

      const siblings = await store.projects.list({ clientId });
      if (siblings.some((p) => p.slug === slug && !p.archived)) {
        return fail(
          409,
          'project_slug_taken',
          `project slug already used: ${slug}`,
        );
      }

      const caps = applyCapabilityPatch(
        defaultCapabilityProfile(),
        body.capabilities,
      );
      if (!caps.ok) return fail(400, caps.code, caps.message);

      const repo = parseRepo(body.repo);
      if (!repo.ok) return fail(400, 'invalid_repo', repo.message);

      const projectId = newId();
      const db = await storeDatabase(projectId, body.databaseUrl);
      if (!db.ok) return db;

      const at = now();
      const project: Project = {
        id: projectId,
        clientId,
        name: name.value,
        slug,
        capabilities: caps.profile,
        ...(repo.value ? { repo: repo.value } : {}),
        database: {
          configured: true,
          connectionRef: db.value.connectionRef,
          hostHint: db.value.hostHint,
        },
        createdAt: at,
        updatedAt: at,
      };
      try {
        await store.projects.insert(project);
      } catch (err) {
        await vault.remove(db.value.connectionRef);
        throw err;
      }
      await ensureDefaultEnvironments(projectId);
      return ok(project);
    },

    async getProject(projectId: string): Promise<PlatformResult<Project>> {
      return findProject(projectId);
    },

    async updateProject(
      projectId: string,
      body: Record<string, unknown>,
    ): Promise<PlatformResult<Project>> {
      const found = await findProject(projectId);
      if (!found.ok) return found;
      const prev = found.value;

      const patch: Partial<Pick<Project, 'name' | 'repo' | 'archived'>> = {};
      if (body.name !== undefined) {
        const name = requiredString(body, 'name', MAX_NAME_LENGTH);
        if (!name.ok) return fail(400, 'invalid_name', name.message);
        patch.name = name.value;
      }
      if (body.repo !== undefined) {
        const repo = parseRepo(body.repo);
        if (!repo.ok) return fail(400, 'invalid_repo', repo.message);
        patch.repo = repo.value;
      }
      if (body.archived !== undefined) {
        if (typeof body.archived !== 'boolean') {
          return fail(400, 'invalid_archived', 'archived must be a boolean');
        }
        patch.archived = body.archived;
      }

      const next: Project = { ...prev, ...patch, updatedAt: now() };
      if (!next.repo) delete next.repo;
      await store.projects.update(next);
      return ok(next);
    },

    /** Rotate the project's BYO database. Environment overrides are unaffected. */
    async rotateProjectDatabase(
      projectId: string,
      body: Record<string, unknown>,
    ): Promise<PlatformResult<Project>> {
      const found = await findProject(projectId);
      if (!found.ok) return found;
      const prev = found.value;

      const db = await storeDatabase(projectId, body.databaseUrl);
      if (!db.ok) return db;

      const database: ProjectDatabase = {
        configured: true,
        connectionRef: db.value.connectionRef,
        hostHint: db.value.hostHint,
      };
      const next: Project = { ...prev, database, updatedAt: now() };
      await store.projects.update(next);
      if (prev.database.connectionRef) {
        await vault.remove(prev.database.connectionRef);
      }
      return ok(next);
    },

    // ---- capabilities --------------------------------------------------

    async getCapabilities(
      projectId: string,
    ): Promise<PlatformResult<EffectiveCapabilities>> {
      const found = await findProject(projectId);
      if (!found.ok) return found;
      return ok(effectiveCapabilities(found.value.capabilities));
    },

    /** `body` is the patch itself: `{ "sandboxes": false }`. */
    async updateCapabilities(
      projectId: string,
      body: unknown,
    ): Promise<PlatformResult<EffectiveCapabilities>> {
      const found = await findProject(projectId);
      if (!found.ok) return found;
      const prev = found.value;

      const result = applyCapabilityPatch(prev.capabilities, body);
      if (!result.ok) return fail(400, result.code, result.message);

      const next: Project = {
        ...prev,
        capabilities: result.profile as CapabilityProfile,
        updatedAt: now(),
      };
      await store.projects.update(next);
      return ok(effectiveCapabilities(next.capabilities));
    },

    // ---- environments --------------------------------------------------

    async listEnvironments(
      projectId: string,
    ): Promise<PlatformResult<ProjectEnvironment[]>> {
      const found = await findProject(projectId);
      if (!found.ok) return found;
      await ensureDefaultEnvironments(projectId);
      const envs = await store.environments.list({ projectId });
      return ok(
        envs.sort(
          (a, b) =>
            envRank(a.slug) - envRank(b.slug) || a.slug.localeCompare(b.slug),
        ),
      );
    },

    async getEnvironment(
      projectId: string,
      slug: string,
    ): Promise<PlatformResult<ProjectEnvironment>> {
      const found = await findProject(projectId);
      if (!found.ok) return found;
      await ensureDefaultEnvironments(projectId);
      return findEnvironment(projectId, slug);
    },

    async createEnvironment(
      projectId: string,
      body: Record<string, unknown>,
    ): Promise<PlatformResult<ProjectEnvironment>> {
      const found = await findProject(projectId);
      if (!found.ok) return found;

      const slugInput = requiredString(body, 'slug', MAX_SLUG_LENGTH);
      if (!slugInput.ok) return fail(400, 'invalid_slug', slugInput.message);
      if (!isValidSlug(slugInput.value)) {
        return fail(
          400,
          'invalid_slug',
          'slug must be lowercase letters, digits, and hyphens (1–63 chars)',
        );
      }
      await ensureDefaultEnvironments(projectId);
      const existing = await store.environments.list({ projectId });
      if (existing.some((e) => e.slug === slugInput.value)) {
        return fail(
          409,
          'environment_exists',
          `environment already exists: ${slugInput.value}`,
        );
      }

      let databaseConnectionRef: string | undefined;
      if (body.databaseUrl !== undefined && body.databaseUrl !== null) {
        const db = await storeDatabase(projectId, body.databaseUrl);
        if (!db.ok) return db;
        databaseConnectionRef = db.value.connectionRef;
      }

      const at = now();
      const env: ProjectEnvironment = {
        id: newId(),
        projectId,
        slug: slugInput.value,
        isDefault: false,
        status: 'idle',
        ...(databaseConnectionRef ? { databaseConnectionRef } : {}),
        createdAt: at,
        updatedAt: at,
      };
      await store.environments.insert(env);
      return ok(env);
    },

    async updateEnvironment(
      projectId: string,
      slug: string,
      body: Record<string, unknown>,
    ): Promise<PlatformResult<ProjectEnvironment>> {
      const found = await findEnvironment(projectId, slug);
      if (!found.ok) return found;
      const prev = found.value;

      const patch: Partial<
        Pick<ProjectEnvironment, 'url' | 'status' | 'databaseConnectionRef'>
      > = {};
      if (body.url !== undefined) {
        if (body.url === null) {
          patch.url = undefined;
        } else if (typeof body.url !== 'string') {
          return fail(400, 'invalid_url', 'url must be a string or null');
        } else {
          const check = checkHttpsUrl(body.url, 'url');
          if (!check.ok) return fail(400, 'invalid_url', check.message);
          patch.url = check.value;
        }
      }
      if (body.status !== undefined) {
        if (!oneOf(body.status, ENVIRONMENT_STATUSES)) {
          return fail(
            400,
            'invalid_status',
            `status must be one of: ${ENVIRONMENT_STATUSES.join(', ')}`,
          );
        }
        patch.status = body.status as EnvironmentStatus;
      }

      let rotatedFrom: string | undefined;
      if (body.databaseUrl !== undefined) {
        if (body.databaseUrl === null) {
          rotatedFrom = prev.databaseConnectionRef;
          patch.databaseConnectionRef = undefined;
        } else {
          const db = await storeDatabase(projectId, body.databaseUrl);
          if (!db.ok) return db;
          rotatedFrom = prev.databaseConnectionRef;
          patch.databaseConnectionRef = db.value.connectionRef;
        }
      }

      const next: ProjectEnvironment = { ...prev, ...patch, updatedAt: now() };
      if (next.url === undefined) delete next.url;
      if (next.databaseConnectionRef === undefined)
        delete next.databaseConnectionRef;
      await store.environments.update(next);
      if (rotatedFrom) await vault.remove(rotatedFrom);
      return ok(next);
    },

    async deleteEnvironment(
      projectId: string,
      slug: string,
    ): Promise<PlatformResult<{ deleted: string }>> {
      const found = await findEnvironment(projectId, slug);
      if (!found.ok) return found;
      const env = found.value;
      if (env.isDefault) {
        return fail(
          403,
          'cannot_delete_default_environment',
          `${slug} is a default environment and cannot be deleted`,
        );
      }
      await store.environments.remove(env.id);
      if (env.databaseConnectionRef) {
        await vault.remove(env.databaseConnectionRef);
      }
      return ok({ deleted: slug });
    },
  };
}

export type PlatformService = ReturnType<typeof createPlatformService>;
