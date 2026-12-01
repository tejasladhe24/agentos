import { describe, expect, test } from 'bun:test';

import {
  applyCapabilityPatch,
  defaultCapabilityProfile,
  effectiveCapabilities,
} from '../index';

describe('capability profile (ticket 181)', () => {
  test('defaults turn every optional capability on', () => {
    const profile = defaultCapabilityProfile();
    expect(Object.values(profile).every((v) => v === true)).toBe(true);
    expect(Object.keys(profile).sort()).toEqual(
      [
        'ai',
        'email',
        'files',
        'otel',
        'sandboxes',
        'sms',
        'storage',
        'workflows',
      ].sort(),
    );
  });

  test('can disable an optional capability', () => {
    const result = applyCapabilityPatch(defaultCapabilityProfile(), {
      sms: false,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.profile.sms).toBe(false);
  });

  test('rejects disabling locked core', () => {
    const result = applyCapabilityPatch(defaultCapabilityProfile(), {
      auth: false,
    });
    expect(result).toMatchObject({ ok: false, code: 'locked_core_capability' });
  });

  test('accepts locked core only as a no-op true', () => {
    const result = applyCapabilityPatch(defaultCapabilityProfile(), {
      'db-store': true,
    });
    expect(result.ok).toBe(true);
  });

  test('rejects unknown capability ids', () => {
    const result = applyCapabilityPatch(defaultCapabilityProfile(), {
      teleport: true,
    });
    expect(result).toMatchObject({ ok: false, code: 'unknown_capability' });
  });

  test('rejects non-boolean values', () => {
    const result = applyCapabilityPatch(defaultCapabilityProfile(), {
      ai: 'no',
    });
    expect(result).toMatchObject({
      ok: false,
      code: 'invalid_capability_value',
    });
  });

  test('a rejected patch applies nothing', () => {
    const current = defaultCapabilityProfile();
    const result = applyCapabilityPatch(current, { sms: false, auth: false });
    expect(result.ok).toBe(false);
    expect(current.sms).toBe(true);
  });

  test('effective view always reports locked core as on', () => {
    const view = effectiveCapabilities(defaultCapabilityProfile());
    expect(view.locked).toEqual({
      auth: true,
      'db-store': true,
      gateway: true,
      events: true,
      audit: true,
    });
  });
});
