import { describe, expect, test } from 'bun:test';

import { isExtensionAvailableForOrg } from '../lib/effective-enablement';
import type { OrgPlanAssignment, Plan } from '../lib/types';

const plan = (extensions: string[]): Plan => ({
  id: 'p1',
  name: 'P',
  extensions,
  limits: {},
  createdAt: 't',
  updatedAt: 't',
});

const assignment = (
  partial: Partial<OrgPlanAssignment> = {},
): OrgPlanAssignment => ({
  orgId: 'o1',
  planId: 'p1',
  updatedAt: 't',
  ...partial,
});

describe('isExtensionAvailableForOrg', () => {
  test('locked extensions always available', () => {
    expect(
      isExtensionAvailableForOrg({
        extensionId: 'auth',
        deploymentEnabled: false,
        plansDisabled: false,
        plan: plan(['x']),
        assignment: null,
        locked: true,
      }),
    ).toBe(true);
  });

  test('deployment disabled blocks', () => {
    expect(
      isExtensionAvailableForOrg({
        extensionId: 'invoice-bot',
        deploymentEnabled: false,
        plansDisabled: false,
        plan: plan(['invoice-bot']),
        assignment: null,
      }),
    ).toBe(false);
  });

  test('plansDisabled (single-org) ignores plan list', () => {
    expect(
      isExtensionAvailableForOrg({
        extensionId: 'invoice-bot',
        deploymentEnabled: true,
        plansDisabled: true,
        plan: plan(['other']),
        assignment: null,
      }),
    ).toBe(true);
  });

  test('empty plan extensions allow all; disabled override wins', () => {
    expect(
      isExtensionAvailableForOrg({
        extensionId: 'a',
        deploymentEnabled: true,
        plansDisabled: false,
        plan: plan([]),
        assignment: null,
      }),
    ).toBe(true);
    expect(
      isExtensionAvailableForOrg({
        extensionId: 'a',
        deploymentEnabled: true,
        plansDisabled: false,
        plan: plan([]),
        assignment: assignment({ disabledExtensions: ['a'] }),
      }),
    ).toBe(false);
  });

  test('plan list + enabled override', () => {
    expect(
      isExtensionAvailableForOrg({
        extensionId: 'b',
        deploymentEnabled: true,
        plansDisabled: false,
        plan: plan(['a']),
        assignment: null,
      }),
    ).toBe(false);
    expect(
      isExtensionAvailableForOrg({
        extensionId: 'b',
        deploymentEnabled: true,
        plansDisabled: false,
        plan: plan(['a']),
        assignment: assignment({ enabledExtensions: ['b'] }),
      }),
    ).toBe(true);
  });
});
