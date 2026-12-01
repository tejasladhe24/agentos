import { LOCKED_CORE_CAPABILITIES, OPTIONAL_CAPABILITIES } from './constants';
import type {
  CapabilityProfile,
  LockedCoreCapabilityId,
  OptionalCapabilityId,
} from './types';

export type CapabilityPatchErrorCode =
  'locked_core_capability' | 'unknown_capability' | 'invalid_capability_value';

export type CapabilityPatchResult =
  | { ok: true; profile: CapabilityProfile }
  | { ok: false; code: CapabilityPatchErrorCode; message: string };

export type EffectiveCapabilities = {
  locked: Record<LockedCoreCapabilityId, true>;
  optional: CapabilityProfile;
};

export function isLockedCoreCapability(
  id: string,
): id is LockedCoreCapabilityId {
  return (LOCKED_CORE_CAPABILITIES as readonly string[]).includes(id);
}

export function isOptionalCapability(id: string): id is OptionalCapabilityId {
  return (OPTIONAL_CAPABILITIES as readonly string[]).includes(id);
}

/** Project create default: every optional capability on (ticket 181). */
export function defaultCapabilityProfile(): CapabilityProfile {
  const profile = {} as CapabilityProfile;
  for (const id of OPTIONAL_CAPABILITIES) profile[id] = true;
  return profile;
}

/**
 * Apply a `{ capabilityId: boolean }` patch to a profile.
 *
 * - Locked core may only be sent as `true` (a no-op). `false` is rejected.
 * - Unknown ids and non-boolean values are rejected.
 * - Nothing is applied unless the whole patch is valid.
 */
export function applyCapabilityPatch(
  current: CapabilityProfile,
  patch: unknown,
): CapabilityPatchResult {
  if (patch === undefined || patch === null) {
    return { ok: true, profile: { ...current } };
  }
  if (typeof patch !== 'object' || Array.isArray(patch)) {
    return {
      ok: false,
      code: 'invalid_capability_value',
      message: 'capabilities must be an object of { id: boolean }',
    };
  }

  const next: CapabilityProfile = { ...current };
  for (const [id, value] of Object.entries(patch)) {
    if (isLockedCoreCapability(id)) {
      if (value === false) {
        return {
          ok: false,
          code: 'locked_core_capability',
          message: `${id} is locked core and cannot be disabled`,
        };
      }
      if (value !== true) {
        return {
          ok: false,
          code: 'invalid_capability_value',
          message: `${id} must be true`,
        };
      }
      continue;
    }
    if (!isOptionalCapability(id)) {
      return {
        ok: false,
        code: 'unknown_capability',
        message: `unknown capability: ${id}`,
      };
    }
    if (typeof value !== 'boolean') {
      return {
        ok: false,
        code: 'invalid_capability_value',
        message: `${id} must be a boolean`,
      };
    }
    next[id] = value;
  }
  return { ok: true, profile: next };
}

/** Read model: locked core is always on; optional flags as stored. */
export function effectiveCapabilities(
  profile: CapabilityProfile,
): EffectiveCapabilities {
  const locked = {} as Record<LockedCoreCapabilityId, true>;
  for (const id of LOCKED_CORE_CAPABILITIES) locked[id] = true;
  return { locked, optional: { ...profile } };
}
