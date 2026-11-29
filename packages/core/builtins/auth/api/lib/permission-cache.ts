/** Soft-fail HTTP client for optional permission caching via cache-store. */

export type PermissionCacheFetch = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export type PermissionCacheConfig = {
  /** e.g. `http://127.0.0.1:6112` */
  baseUrl: string;
  /** Default 30s. */
  ttlSeconds?: number;
  /** Injected for tests. */
  fetchImpl?: PermissionCacheFetch;
};

export const DEFAULT_PERMISSION_CACHE_TTL_SECONDS = 30;

/** Revision key — bumping it invalidates all cached checks for that user/org. */
export function permissionCacheRevKey(userKey: string): string {
  return `auth:perm-rev:${userKey}`;
}

export function permissionCacheKey(
  userKey: string,
  permission: string,
  rev = '0',
): string {
  return `auth:perm:${userKey}:${rev}:${permission}`;
}

async function cacheGetRaw(
  config: PermissionCacheConfig,
  key: string,
): Promise<unknown | undefined> {
  const fetchImpl = config.fetchImpl ?? fetch;
  try {
    const res = await fetchImpl(new URL('/get', config.baseUrl).toString(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key }),
    });
    if (!res.ok) return undefined;
    const body = (await res.json()) as { value?: unknown };
    return body.value;
  } catch {
    return undefined;
  }
}

async function cacheSetRaw(
  config: PermissionCacheConfig,
  key: string,
  value: unknown,
  ttl: number,
): Promise<void> {
  const fetchImpl = config.fetchImpl ?? fetch;
  try {
    await fetchImpl(new URL('/set', config.baseUrl).toString(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key, value, ttl }),
    });
  } catch {
    // soft-fail
  }
}

async function readRevision(
  config: PermissionCacheConfig,
  userKey: string,
): Promise<string> {
  const value = await cacheGetRaw(config, permissionCacheRevKey(userKey));
  if (typeof value === 'string' && value.length > 0) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '0';
}

/**
 * Best-effort GET from cache-store. Returns `undefined` on miss / error.
 */
export async function cacheGetAllowed(
  config: PermissionCacheConfig,
  userKey: string,
  permission: string,
): Promise<boolean | undefined> {
  const rev = await readRevision(config, userKey);
  const value = await cacheGetRaw(
    config,
    permissionCacheKey(userKey, permission, rev),
  );
  if (
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    typeof (value as { allowed?: unknown }).allowed === 'boolean'
  ) {
    return (value as { allowed: boolean }).allowed;
  }
  return undefined;
}

/**
 * Best-effort SET into cache-store. Ignores all failures.
 */
export async function cacheSetAllowed(
  config: PermissionCacheConfig,
  userKey: string,
  permission: string,
  allowed: boolean,
): Promise<void> {
  const ttl = config.ttlSeconds ?? DEFAULT_PERMISSION_CACHE_TTL_SECONDS;
  const rev = await readRevision(config, userKey);
  await cacheSetRaw(
    config,
    permissionCacheKey(userKey, permission, rev),
    { allowed },
    ttl,
  );
}

/**
 * Soft-fail invalidation for one user (+ active org key segment).
 * Bumps the revision so prior `auth:perm:…` entries are ignored.
 */
export async function cacheInvalidateUser(
  config: PermissionCacheConfig,
  userKey: string,
): Promise<void> {
  const ttl = Math.max(
    config.ttlSeconds ?? DEFAULT_PERMISSION_CACHE_TTL_SECONDS,
    86_400,
  );
  await cacheSetRaw(
    config,
    permissionCacheRevKey(userKey),
    String(Date.now()),
    ttl,
  );
}

/** `userId:orgId` key used by `/permissions/check`. */
export function permissionCacheUserKey(
  userId: string,
  orgId: string | null | undefined,
): string {
  return orgId ? `${userId}:${orgId}` : userId;
}
