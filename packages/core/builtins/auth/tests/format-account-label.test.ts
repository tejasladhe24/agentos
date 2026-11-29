import { describe, expect, test } from 'bun:test';
import { formatAccountLabel } from '../ui/lib/format-account-label';

describe('formatAccountLabel', () => {
  test('maps known role and provider ids', () => {
    expect(formatAccountLabel('org_admin')).toBe('Org Admin');
    expect(formatAccountLabel('org_member')).toBe('Org Member');
    expect(formatAccountLabel('system_admin')).toBe('System Admin');
    expect(formatAccountLabel('oidc')).toBe('OIDC');
    expect(formatAccountLabel('saml')).toBe('SAML');
    expect(formatAccountLabel('verified')).toBe('Verified');
    expect(formatAccountLabel('pending')).toBe('Pending');
  });

  test('title-cases unknown snake_case and hyphenated ids', () => {
    expect(formatAccountLabel('custom_role')).toBe('Custom Role');
    expect(formatAccountLabel('hitl-queue')).toBe('HITL Queue');
  });

  test('is case-insensitive for known keys', () => {
    expect(formatAccountLabel('ORG_ADMIN')).toBe('Org Admin');
    expect(formatAccountLabel('Oidc')).toBe('OIDC');
  });
});
