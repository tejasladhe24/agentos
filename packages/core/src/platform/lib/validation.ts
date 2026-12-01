import { MAX_SLUG_LENGTH, MAX_URL_LENGTH, SLUG_PATTERN } from './constants';

export type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

/** Required trimmed string field, length-limited. */
export function requiredString(
  body: Record<string, unknown>,
  key: string,
  max: number,
): Parsed<string> {
  const raw = body[key];
  if (raw === undefined || raw === null) {
    return { ok: false, message: `${key} is required` };
  }
  if (typeof raw !== 'string') {
    return { ok: false, message: `${key} must be a string` };
  }
  const value = raw.trim();
  if (!value) return { ok: false, message: `${key} is required` };
  if (value.length > max) {
    return { ok: false, message: `${key} must be at most ${max} characters` };
  }
  return { ok: true, value };
}

/** Optional trimmed string field. Empty or absent → undefined. */
export function optionalString(
  body: Record<string, unknown>,
  key: string,
  max: number,
): Parsed<string | undefined> {
  const raw = body[key];
  if (raw === undefined || raw === null) return { ok: true, value: undefined };
  if (typeof raw !== 'string') {
    return { ok: false, message: `${key} must be a string` };
  }
  const value = raw.trim();
  if (!value) return { ok: true, value: undefined };
  if (value.length > max) {
    return { ok: false, message: `${key} must be at most ${max} characters` };
  }
  return { ok: true, value };
}

export function isValidSlug(value: string): boolean {
  return value.length <= MAX_SLUG_LENGTH && SLUG_PATTERN.test(value);
}

/** Derive a slug from a display name. Returns '' when nothing usable remains. */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, '');
}

export type DatabaseUrlCheck =
  | { ok: true; value: string; hostHint: string }
  | { ok: false; message: string };

/**
 * Validate a BYO Postgres connection string. Messages never echo the input,
 * because it contains credentials.
 */
export function checkPostgresUrl(raw: unknown): DatabaseUrlCheck {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { ok: false, message: 'databaseUrl is required' };
  }
  const value = raw.trim();
  if (value.length > MAX_URL_LENGTH) {
    return {
      ok: false,
      message: `databaseUrl must be at most ${MAX_URL_LENGTH} characters`,
    };
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, message: 'databaseUrl must be a valid URL' };
  }
  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    return {
      ok: false,
      message: 'databaseUrl must use postgres:// or postgresql://',
    };
  }
  if (!url.hostname) {
    return { ok: false, message: 'databaseUrl must include a host' };
  }
  return {
    ok: true,
    value,
    hostHint: url.port ? `${url.hostname}:${url.port}` : url.hostname,
  };
}

/** Public https URL (repo, environment URL). */
export function checkHttpsUrl(
  raw: string,
  label: string,
): { ok: true; value: string } | { ok: false; message: string } {
  if (raw.length > MAX_URL_LENGTH) {
    return {
      ok: false,
      message: `${label} must be at most ${MAX_URL_LENGTH} characters`,
    };
  }
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:') {
      return { ok: false, message: `${label} must use https://` };
    }
    return { ok: true, value: url.toString() };
  } catch {
    return { ok: false, message: `${label} must be a valid URL` };
  }
}
