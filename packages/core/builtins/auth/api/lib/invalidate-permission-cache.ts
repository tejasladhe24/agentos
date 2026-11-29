import type { AuthContext } from './create-auth';
import {
  cacheInvalidateUser,
  permissionCacheUserKey,
} from './permission-cache';

/** Soft-fail: bump permission-cache revision for one user in an org. */
export async function invalidateUserPermissionCache(
  ctx: AuthContext,
  userId: string,
  orgId: string,
): Promise<void> {
  if (!ctx.permissionCache) return;
  await cacheInvalidateUser(
    ctx.permissionCache,
    permissionCacheUserKey(userId, orgId),
  );
}

/** Soft-fail: invalidate every listed member (e.g. after group rule changes). */
export async function invalidateUsersPermissionCache(
  ctx: AuthContext,
  orgId: string,
  userIds: readonly string[],
): Promise<void> {
  if (!ctx.permissionCache || userIds.length === 0) return;
  await Promise.all(
    userIds.map((userId) => invalidateUserPermissionCache(ctx, userId, orgId)),
  );
}
