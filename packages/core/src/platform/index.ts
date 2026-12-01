export {
  CLIENTS_COLLECTION,
  PROJECT_CONNECTIONS_COLLECTION,
  PROJECT_ENVIRONMENTS_COLLECTION,
  PROJECTS_COLLECTION,
  DEFAULT_ENVIRONMENT_SLUGS,
  LOCKED_CORE_CAPABILITIES,
  OPTIONAL_CAPABILITIES,
  PLAN_TIERS,
  BUILTIN_POOLS,
  ENVIRONMENT_STATUSES,
} from './lib/constants';
export {
  applyCapabilityPatch,
  defaultCapabilityProfile,
  effectiveCapabilities,
  isLockedCoreCapability,
  isOptionalCapability,
  type CapabilityPatchResult,
  type EffectiveCapabilities,
} from './lib/capabilities';
export {
  checkHttpsUrl,
  checkPostgresUrl,
  isValidSlug,
  optionalString,
  requiredString,
  slugify,
} from './lib/validation';
export {
  createConnectionVault,
  parsePlatformSecretsKey,
  VaultUnavailableError,
  type ConnectionVault,
} from './lib/vault';
export {
  createDbCollection,
  createDbConnectionVault,
  createDbPlatformStore,
  createMemoryCollection,
  createMemoryConnectionVault,
  createMemoryPlatformStore,
} from './lib/store';
export {
  createPlatformService,
  type PlatformError,
  type PlatformResult,
  type PlatformService,
  type PlatformServiceDeps,
} from './lib/service';
export type {
  BuiltinPool,
  CapabilityProfile,
  Client,
  Collection,
  ConnectionRecord,
  EnvironmentStatus,
  LockedCoreCapabilityId,
  OptionalCapabilityId,
  PlanTier,
  PlatformStore,
  Project,
  ProjectDatabase,
  ProjectEnvironment,
  ProjectRepo,
  Where,
} from './lib/types';
