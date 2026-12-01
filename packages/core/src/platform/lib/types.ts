import type {
  BUILTIN_POOLS,
  ENVIRONMENT_STATUSES,
  LOCKED_CORE_CAPABILITIES,
  OPTIONAL_CAPABILITIES,
  PLAN_TIERS,
} from './constants';

export type LockedCoreCapabilityId = (typeof LOCKED_CORE_CAPABILITIES)[number];
export type OptionalCapabilityId = (typeof OPTIONAL_CAPABILITIES)[number];
export type CapabilityProfile = Record<OptionalCapabilityId, boolean>;
export type PlanTier = (typeof PLAN_TIERS)[number];
export type BuiltinPool = (typeof BUILTIN_POOLS)[number];
export type EnvironmentStatus = (typeof ENVIRONMENT_STATUSES)[number];

/** Billing account above tenant orgs (ADR 008). */
export type Client = {
  id: string;
  name: string;
  slug: string;
  planTier: PlanTier;
  builtinPool: BuiltinPool;
  /** Linked tenant orgs (product data isolation). */
  orgIds: string[];
  archived?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ProjectRepo = {
  provider?: string;
  url?: string;
  defaultBranch?: string;
};

/**
 * Project database reference. The connection string itself is encrypted in
 * the connections collection and is never part of this record.
 */
export type ProjectDatabase = {
  configured: boolean;
  connectionRef?: string;
  /** Host only (no credentials), for display. */
  hostHint?: string;
};

/** Deployable unit under a client (ADR 008). */
export type Project = {
  id: string;
  clientId: string;
  name: string;
  slug: string;
  capabilities: CapabilityProfile;
  repo?: ProjectRepo;
  database: ProjectDatabase;
  archived?: boolean;
  createdAt: string;
  updatedAt: string;
};

/** Deploy slice of a project (ticket 194). */
export type ProjectEnvironment = {
  id: string;
  projectId: string;
  slug: string;
  isDefault: boolean;
  url?: string;
  status: EnvironmentStatus;
  /** Environment-level BYO database override. Unset → project database. */
  databaseConnectionRef?: string;
  createdAt: string;
  updatedAt: string;
};

/** Encrypted connection string at rest (AES-256-GCM). */
export type ConnectionRecord = {
  id: string;
  projectId: string;
  ciphertext: string;
  iv: string;
  alg: 'AES-256-GCM';
  createdAt: string;
};

export type Where = Record<string, string | number | boolean>;

/** Minimal document collection over db-store (or memory in tests). */
export type Collection<T extends { id: string }> = {
  list(where?: Where): Promise<T[]>;
  get(id: string): Promise<T | undefined>;
  insert(doc: T): Promise<void>;
  update(doc: T): Promise<void>;
  remove(id: string): Promise<void>;
};

export type PlatformStore = {
  clients: Collection<Client>;
  projects: Collection<Project>;
  environments: Collection<ProjectEnvironment>;
};
