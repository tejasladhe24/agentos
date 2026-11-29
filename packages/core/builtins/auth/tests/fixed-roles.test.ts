import { describe, expect, test } from 'bun:test';

import {
  ORG_MEMBERSHIP_ROLES,
  PLATFORM_ROLES,
  PUBLIC_TOKEN_ROLE,
  SYSTEM_ADMIN_ROLE,
} from '../api/lib/constants';
import {
  canonicalizeOrgMembershipRole,
  isOrgAdminRole,
  isOrgMembershipRole,
  ORG_ROLE_MEMBER,
  ORG_ROLE_ORG_ADMIN,
} from '../api/lib/org-roles';

describe('ticket 155 fixed roles', () => {
  test('PLATFORM_ROLES is the three fixed roles only', () => {
    expect([...PLATFORM_ROLES]).toEqual([
      'system_admin',
      'org_admin',
      'org_member',
    ]);
    expect(PLATFORM_ROLES).not.toContain('operator');
    expect(PLATFORM_ROLES).not.toContain('reviewer');
    expect(PLATFORM_ROLES).not.toContain('sales');
    expect(PLATFORM_ROLES).not.toContain('viewer');
    expect(PLATFORM_ROLES).not.toContain('external_viewer');
  });

  test('public token claim stays outside membership catalog', () => {
    expect(PUBLIC_TOKEN_ROLE).toBe('external_viewer');
    expect(ORG_MEMBERSHIP_ROLES).not.toContain(PUBLIC_TOKEN_ROLE);
    expect(SYSTEM_ADMIN_ROLE).toBe('system_admin');
  });

  test('canonicalizeOrgMembershipRole maps legacy portfolio roles', () => {
    expect(canonicalizeOrgMembershipRole('owner')).toBe(ORG_ROLE_ORG_ADMIN);
    expect(canonicalizeOrgMembershipRole('admin')).toBe(ORG_ROLE_ORG_ADMIN);
    expect(canonicalizeOrgMembershipRole('org_admin')).toBe(ORG_ROLE_ORG_ADMIN);
    expect(canonicalizeOrgMembershipRole('member')).toBe(ORG_ROLE_MEMBER);
    expect(canonicalizeOrgMembershipRole('viewer')).toBe(ORG_ROLE_MEMBER);
    expect(canonicalizeOrgMembershipRole('reviewer')).toBe(ORG_ROLE_MEMBER);
    expect(canonicalizeOrgMembershipRole('sales')).toBe(ORG_ROLE_MEMBER);
    expect(canonicalizeOrgMembershipRole('org_member')).toBe(ORG_ROLE_MEMBER);
    expect(canonicalizeOrgMembershipRole('system_admin')).toBeNull();
    expect(canonicalizeOrgMembershipRole('external_viewer')).toBeNull();
    expect(canonicalizeOrgMembershipRole('custom_role')).toBeNull();
  });

  test('isOrgAdminRole / isOrgMembershipRole helpers', () => {
    expect(isOrgAdminRole('owner')).toBe(true);
    expect(isOrgAdminRole('member')).toBe(false);
    expect(isOrgMembershipRole('reviewer')).toBe(true);
    expect(isOrgMembershipRole('sales')).toBe(true);
    expect(isOrgMembershipRole('bogus')).toBe(false);
  });
});
