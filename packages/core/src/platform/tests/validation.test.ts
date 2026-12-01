import { describe, expect, test } from 'bun:test';

import {
  checkHttpsUrl,
  checkPostgresUrl,
  isValidSlug,
  slugify,
} from '../index';

describe('slugs', () => {
  test('accepts DNS-label slugs', () => {
    expect(isValidSlug('acme')).toBe(true);
    expect(isValidSlug('acme-2')).toBe(true);
    expect(isValidSlug('a')).toBe(true);
  });

  test('rejects uppercase, edges, and overlong slugs', () => {
    expect(isValidSlug('Acme')).toBe(false);
    expect(isValidSlug('-acme')).toBe(false);
    expect(isValidSlug('acme-')).toBe(false);
    expect(isValidSlug('a'.repeat(64))).toBe(false);
  });

  test('slugify derives a valid slug from a display name', () => {
    expect(slugify('  Acme Corp & Co!  ')).toBe('acme-corp-co');
    expect(slugify('!!!')).toBe('');
    expect(isValidSlug(slugify('Acme Corp'))).toBe(true);
  });
});

describe('BYO Postgres URL', () => {
  test('accepts postgres:// and returns a host-only hint', () => {
    const result = checkPostgresUrl(
      'postgres://user:secret@db.example.com:5432/app?sslmode=require',
    );
    expect(result).toMatchObject({ ok: true, hostHint: 'db.example.com:5432' });
  });

  test('accepts postgresql://', () => {
    expect(checkPostgresUrl('postgresql://u:p@h/db').ok).toBe(true);
  });

  test('rejects other schemes (Turso / sqlite / mysql)', () => {
    for (const bad of [
      'libsql://x.turso.io',
      'sqlite:///tmp/x.db',
      'mysql://u:p@h/db',
    ]) {
      const result = checkPostgresUrl(bad);
      expect(result.ok).toBe(false);
    }
  });

  test('error messages never echo the connection string', () => {
    const secret = 'postgres://user:hunter2@:bad';
    const result = checkPostgresUrl(secret);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).not.toContain('hunter2');
  });

  test('missing or non-string is required', () => {
    expect(checkPostgresUrl(undefined)).toMatchObject({ ok: false });
    expect(checkPostgresUrl('   ')).toMatchObject({ ok: false });
  });
});

describe('https URLs', () => {
  test('requires https', () => {
    expect(checkHttpsUrl('https://github.com/acme/app', 'repo.url').ok).toBe(
      true,
    );
    expect(checkHttpsUrl('http://example.com', 'url').ok).toBe(false);
    expect(checkHttpsUrl('not a url', 'url').ok).toBe(false);
  });
});
