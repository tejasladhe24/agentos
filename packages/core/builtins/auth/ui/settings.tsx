import { parseErrorBody } from '@agentos/core/client/lib/host-json';
import { SettingsPage } from '@agentos/core/client/components/settings-page';
import { useCallback, useEffect, useState } from 'react';
import {
  useHostApi,
  useHostNavigation,
  useHostNotifications,
  useSettingsTarget,
} from '@agentos/core/client';
import {
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLegend,
  FieldSeparator,
  FieldSet,
} from '@agentos/ui/components/field';
import { LoadingState } from '@agentos/ui/components/loading-state';
import { AccountOrganizationSettingsSection } from './components/account-organization-settings-section';
import { AccountPermissionGroupsSection } from './components/account-permission-groups-section';
import { AccountProfileSection } from './components/account-profile-section';
import { AccountSecuritySection } from './components/account-security-section';
import { AccountSessionSection } from './components/account-session-section';
import { AccountSsoSettingsSection } from './components/account-sso-settings-section';
import {
  isAdminSessionRoles,
  type AccountOrgInvite,
  type AccountOrgMember,
  type AccountRoleEntry,
  type AccountSessionView,
} from './lib/account-types';
import {
  canImpersonateMember,
  startImpersonationAndReload,
} from './lib/account-impersonation';
import {
  parseAuthSettingsSection,
  parseMembersPayload,
  parseRolesPayload,
  parseSession,
} from './lib/parse-account-payloads';
import { createToastFailures } from './lib/toast-failures';
import { useAccountPermissionGroups } from './lib/use-account-permission-groups';
import { useAccountSso } from './lib/use-account-sso';

/**
 * Auth extension settings view — mounted by the Shell Settings host.
 *
 * - `profile`: Profile, Security, and Session
 * - `organization`: Organizations, Roles, Members
 * - `permissions`: Permission groups + full-page policy editor
 * - `sso`: Single sign-on connections, domains, and policy
 */
export default function AuthSettings() {
  const api = useHostApi();
  const notifications = useHostNotifications();
  const navigation = useHostNavigation();
  const target = useSettingsTarget();
  const section = parseAuthSettingsSection(target.section);
  const [session, setSession] = useState<AccountSessionView | null>(null);
  const [availableRoles, setAvailableRoles] = useState<AccountRoleEntry[]>([]);
  const [members, setMembers] = useState<AccountOrgMember[]>([]);
  const [invites, setInvites] = useState<AccountOrgInvite[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshOrgDetails = useCallback(async () => {
    const [rolesRes, membersRes] = await Promise.all([
      api.fetch('/roles'),
      api.fetch('/orgs/members'),
    ]);
    if (rolesRes.ok) {
      try {
        setAvailableRoles(parseRolesPayload(rolesRes.body));
      } catch {
        setAvailableRoles([]);
      }
    }
    if (membersRes.ok) {
      try {
        const parsed = parseMembersPayload(membersRes.body);
        setMembers(parsed.members);
        setInvites(parsed.invites);
      } catch {
        setMembers([]);
        setInvites([]);
      }
    }
  }, [api]);

  const {
    ssoConnections,
    ssoDomains,
    ssoPolicy,
    clearSsoState,
    refreshSsoDetails,
    onCreateSsoConnection,
    onDeleteSsoConnection,
    onAddSsoDomain,
    onVerifySsoDomain,
    onDeleteSsoDomain,
    onSetSsoRequired,
  } = useAccountSso(api, notifications);

  const {
    permissionGroups,
    permissionCatalog,
    clearPermissionGroups,
    refreshPermissionGroups,
    onRefreshPermissionGroup,
    onCreatePermissionGroup,
    onUpdatePermissionGroup,
    onSetPermissionGroupPermissions,
    onDeletePermissionGroup,
    onAddPermissionGroupMember,
    onRemovePermissionGroupMember,
  } = useAccountPermissionGroups(api, notifications);

  const refreshSession = useCallback(async () => {
    const res = await api.fetch('/session');
    if (res.status === 401) {
      setSession({ user: null, roles: [], orgId: null, orgs: [] });
      return;
    }
    if (!res.ok) {
      setSession({ user: null, roles: [], orgId: null, orgs: [] });
      if (res.status === 502) {
        const message =
          'Auth API unreachable (502). Run: pnpm --filter @agentos/core run auth:dev';
        setError(message);
        void notifications.show(message, 'error');
      }
      return;
    }
    const next = parseSession(res.body);
    setSession(next);
    setError(null);
    if (next.user && next.orgId) {
      await refreshOrgDetails();
      await refreshPermissionGroups();
      await refreshSsoDetails();
    } else {
      setAvailableRoles([]);
      clearPermissionGroups();
      setMembers([]);
      setInvites([]);
      clearSsoState();
    }
  }, [
    api,
    clearPermissionGroups,
    clearSsoState,
    notifications,
    refreshOrgDetails,
    refreshPermissionGroups,
    refreshSsoDetails,
  ]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  async function onSaveName(name: string) {
    const res = await api.fetch('/update-profile', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) {
      throw new Error(parseErrorBody(res.body, 'Failed to update name'));
    }
    setSession(parseSession(res.body));
    await notifications.show('Display name updated', 'info');
  }

  async function onChangePassword(input: {
    currentPassword: string;
    newPassword: string;
  }) {
    const res = await api.fetch('/change-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      throw new Error(parseErrorBody(res.body, 'Failed to change password'));
    }
    await notifications.show('Password updated', 'info');
    await refreshSession();
  }

  async function onCreateOrg(name: string) {
    const res = await api.fetch('/orgs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) {
      throw new Error(
        parseErrorBody(res.body, 'Failed to create organization'),
      );
    }
    setSession(parseSession(res.body));
    await refreshOrgDetails();
    await notifications.show('Organization created', 'info');
  }

  async function onSwitchOrg(orgId: string) {
    const res = await api.fetch('/orgs/switch', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ orgId }),
    });
    if (!res.ok) {
      throw new Error(
        parseErrorBody(res.body, 'Failed to switch organization'),
      );
    }
    setSession(parseSession(res.body));
    await refreshOrgDetails();
    await notifications.show('Organization switched', 'info');
  }

  async function onUpdateOrg(orgId: string, name: string) {
    const res = await api.fetch(`/orgs/${encodeURIComponent(orgId)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) {
      throw new Error(
        parseErrorBody(res.body, 'Failed to update organization'),
      );
    }
    setSession(parseSession(res.body));
    await notifications.show('Organization updated', 'info');
  }

  async function onDeleteOrg(orgId: string) {
    const res = await api.fetch(`/orgs/${encodeURIComponent(orgId)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      throw new Error(
        parseErrorBody(res.body, 'Failed to delete organization'),
      );
    }
    setSession(parseSession(res.body));
    await refreshOrgDetails();
    await notifications.show('Organization deleted', 'info');
  }

  async function onSaveRole(role: string, permissions: string[]) {
    const res = await api.fetch(
      `/roles/${encodeURIComponent(role)}/permissions`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ permissions }),
      },
    );
    if (!res.ok) {
      throw new Error(parseErrorBody(res.body, 'Failed to save role'));
    }
    await refreshOrgDetails();
    await notifications.show(`Role "${role}" saved`, 'info');
  }

  async function onDeleteRole(role: string) {
    const res = await api.fetch(`/roles/${encodeURIComponent(role)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      throw new Error(parseErrorBody(res.body, 'Failed to delete role'));
    }
    setAvailableRoles(parseRolesPayload(res.body));
    await notifications.show(`Role "${role}" deleted`, 'info');
  }

  async function onInviteMember(input: { email: string; role: string }) {
    const res = await api.fetch('/orgs/members/invite', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      throw new Error(parseErrorBody(res.body, 'Failed to invite member'));
    }
    const parsed = parseMembersPayload(res.body);
    setMembers(parsed.members);
    setInvites(parsed.invites);
    const data = JSON.parse(res.body) as {
      status?: string;
      emailSent?: boolean;
    };
    if (data.status === 'added') {
      await notifications.show(`${input.email} added to organization`, 'info');
    } else if (data.emailSent === false) {
      await notifications.show(
        `Invite created for ${input.email}, but the email could not be sent`,
        'warning',
      );
    } else {
      await notifications.show(`Invite emailed to ${input.email}`, 'info');
    }
  }

  async function onRevokeInvite(inviteId: string) {
    const res = await api.fetch(
      `/orgs/invites/${encodeURIComponent(inviteId)}`,
      { method: 'DELETE' },
    );
    if (!res.ok) {
      throw new Error(parseErrorBody(res.body, 'Failed to revoke invite'));
    }
    const data = JSON.parse(res.body) as { invites?: AccountOrgInvite[] };
    setInvites(data.invites ?? []);
    await notifications.show('Invite revoked', 'info');
  }

  async function onChangeMemberRole(userId: string, role: string) {
    const res = await api.fetch('/orgs/members/roles', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId, role }),
    });
    if (!res.ok) {
      throw new Error(parseErrorBody(res.body, 'Failed to update member role'));
    }
    setMembers(parseMembersPayload(res.body).members);
    await notifications.show('Member role updated', 'info');
  }

  async function onRemoveMember(userId: string) {
    const res = await api.fetch('/orgs/members/remove', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
    if (!res.ok) {
      throw new Error(parseErrorBody(res.body, 'Failed to remove member'));
    }
    setMembers(parseMembersPayload(res.body).members);
    await notifications.show('Member removed', 'info');
  }

  async function onSignOut() {
    setBusy(true);
    setError(null);
    try {
      await api.fetch('/sign-out', { method: 'POST' });
      setSession({ user: null, roles: [], orgId: null, orgs: [] });
      // Settings runs in a sandboxed iframe (`allow-top-navigation` is off),
      // so `window.top.location` is blocked. Ask the Shell to leave instead.
      await navigation.openExternal(
        new URL('/login', window.location.origin).href,
        { sameTab: true },
      );
    } finally {
      setBusy(false);
    }
  }

  const toastFailures = createToastFailures(notifications);

  const isAdmin = Boolean(
    session &&
    (isAdminSessionRoles(session.roles) ||
      session.isSystemAdmin ||
      session.isOperator),
  );
  const tenancyOrgs = session?.tenancy?.orgs ?? 'multi';
  const canSwitchOrg =
    session?.tenancy?.orgSwitching ?? tenancyOrgs === 'multi';
  const canCreateOrg = isAdmin && tenancyOrgs === 'multi';
  const canManageSso =
    Boolean(session?.isSystemAdmin || session?.isOperator) ||
    (isAdmin && (session?.tenancy?.orgAdminCan ?? []).includes('sso'));

  async function onRequestJoin(orgId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await api.fetch('/orgs/join-requests', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ orgId }),
      });
      if (!res.ok) {
        throw new Error(parseErrorBody(res.body, 'Failed to request join'));
      }
      setSession(parseSession(res.body));
      await notifications.show('Join request sent', 'info');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsPage data-slot="auth-settings" data-account-section={section}>
      {!session ? (
        <LoadingState size="sm">Loading session…</LoadingState>
      ) : !session.user ? (
        <FieldSet>
          <FieldLegend>Not signed in</FieldLegend>
          <FieldDescription>
            Open <span className="font-medium text-foreground">/login</span> to
            authenticate
          </FieldDescription>
          {error ? <FieldError>{error}</FieldError> : null}
        </FieldSet>
      ) : (
        <FieldGroup className="gap-8">
          {error ? <FieldError>{error}</FieldError> : null}
          {section === 'profile' ? (
            <>
              <AccountProfileSection
                email={session.user.email}
                name={session.user.name}
                busy={busy}
                onSaveName={toastFailures(onSaveName)}
              />
              <FieldSeparator />
              <AccountSecuritySection
                busy={busy}
                onChangePassword={toastFailures(onChangePassword)}
              />
              <FieldSeparator />
              <AccountSessionSection
                busy={busy}
                onSignOut={toastFailures(onSignOut)}
              />
            </>
          ) : null}
          {section === 'permissions' ? (
            <AccountPermissionGroupsSection
              groups={permissionGroups}
              catalog={permissionCatalog}
              members={members}
              isAdmin={isAdmin}
              busy={busy}
              onRefreshGroup={toastFailures(onRefreshPermissionGroup)}
              onCreateGroup={toastFailures(onCreatePermissionGroup)}
              onUpdateGroup={toastFailures(onUpdatePermissionGroup)}
              onSetGroupPermissions={toastFailures(
                onSetPermissionGroupPermissions,
              )}
              onDeleteGroup={toastFailures(onDeletePermissionGroup)}
              onAddMember={toastFailures(onAddPermissionGroupMember)}
              onRemoveMember={toastFailures(onRemovePermissionGroupMember)}
            />
          ) : null}
          {section === 'sso' ? (
            <AccountSsoSettingsSection
              canManageSso={canManageSso}
              busy={busy}
              connections={ssoConnections}
              domains={ssoDomains}
              policy={ssoPolicy}
              onCreateConnection={toastFailures(onCreateSsoConnection)}
              onDeleteConnection={toastFailures(onDeleteSsoConnection)}
              onAddDomain={toastFailures(onAddSsoDomain)}
              onVerifyDomain={toastFailures(onVerifySsoDomain)}
              onDeleteDomain={toastFailures(onDeleteSsoDomain)}
              onSetSsoRequired={toastFailures(onSetSsoRequired)}
            />
          ) : null}
          {section === 'organization' ? (
            <AccountOrganizationSettingsSection
              session={session}
              isAdmin={isAdmin}
              canCreateOrg={canCreateOrg}
              canSwitchOrg={canSwitchOrg}
              busy={busy}
              availableRoles={availableRoles}
              members={members}
              invites={invites}
              onCreateOrg={toastFailures(onCreateOrg)}
              onSwitchOrg={toastFailures(onSwitchOrg)}
              onUpdateOrg={toastFailures(onUpdateOrg)}
              onDeleteOrg={toastFailures(onDeleteOrg)}
              onRequestJoin={toastFailures(onRequestJoin)}
              onSaveRole={toastFailures(onSaveRole)}
              onDeleteRole={toastFailures(onDeleteRole)}
              onInviteMember={toastFailures(onInviteMember)}
              onRevokeInvite={toastFailures(onRevokeInvite)}
              onChangeMemberRole={toastFailures(onChangeMemberRole)}
              onRemoveMember={toastFailures(onRemoveMember)}
              onImpersonate={toastFailures((id) =>
                startImpersonationAndReload(api, id),
              )}
              canImpersonateMember={(m) => canImpersonateMember(session, m)}
            />
          ) : null}
        </FieldGroup>
      )}
    </SettingsPage>
  );
}
