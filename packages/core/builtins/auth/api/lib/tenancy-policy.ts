import type { OrgAdminCapability, ResolvedTenancy } from '@agentos/core/config';

import { isOrgAdminRole } from './org-roles';
import type { AuthDb } from './rbac-store';

/**
 * Operator always allowed. Otherwise: org_admin of `orgId` and capability ∈
 * `tenancy.orgAdminCan`.
 */
export async function canOrgAdmin(input: {
  db: AuthDb;
  userId: string;
  orgId: string;
  capability: OrgAdminCapability;
  tenancy: ResolvedTenancy;
  isOperator: boolean;
}): Promise<boolean> {
  if (input.isOperator) return true;
  if (!input.tenancy.orgAdminCan.includes(input.capability)) return false;

  const result = await input.db.client.query<{ role: string }>(
    `SELECT role FROM org_members WHERE org_id = $1 AND user_id = $2 LIMIT 1`,
    [input.orgId, input.userId],
  );
  const role = result.rows[0]?.role;
  if (!role) return false;
  return isOrgAdminRole(role);
}
