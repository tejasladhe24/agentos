import { parseErrorBody } from '@agentos/core/client/lib/host-json';
import type { HostFetchInit, HostFetchResponse } from '@agentos/core/client';
import type { AccountOrgMember, AccountSessionView } from './account-types';

/** Who may see "View as" for a member row (ticket 160). */
export function canImpersonateMember(
  session: AccountSessionView | null,
  member: AccountOrgMember,
): boolean {
  if (!session || session.impersonating) return false;
  if (session.isSystemAdmin === true || session.isOperator === true) {
    return member.userId !== session.user?.id;
  }
  if (session.roles.includes('org_admin')) {
    return member.role === 'org_member';
  }
  return false;
}

/** POST /impersonation/start then reload so Shell picks up the banner. */
export async function startImpersonationAndReload(
  api: {
    fetch: (path: string, init?: HostFetchInit) => Promise<HostFetchResponse>;
  },
  userId: string,
): Promise<void> {
  const res = await api.fetch('/impersonation/start', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ userId }),
  });
  if (!res.ok) {
    throw new Error(parseErrorBody(res.body, 'Failed to start impersonation'));
  }
  window.location.reload();
}
