import { FieldSeparator } from '@agentos/ui/components/field';
import { AccountMembersSection } from './account-members-section';
import { AccountOrganizationSection } from './account-organization-section';
import { AccountPermissionGroupsSection } from './account-permission-groups-section';
import { AccountRolesSection } from './account-roles-section';
import { AccountSsoSection } from './account-sso-section';
import type {
  AccountOrgInvite,
  AccountOrgMember,
  AccountPermissionCatalogResource,
  AccountPermissionGroup,
  AccountRoleEntry,
  AccountSessionView,
  AccountSsoConnection,
  AccountSsoDomain,
  AccountSsoPolicy,
} from '../lib/account-types';

type Props = {
  session: AccountSessionView;
  isAdmin: boolean;
  canCreateOrg: boolean;
  canSwitchOrg: boolean;
  canManageSso: boolean;
  busy: boolean;
  availableRoles: AccountRoleEntry[];
  permissionGroups: AccountPermissionGroup[];
  permissionCatalog: AccountPermissionCatalogResource[];
  members: AccountOrgMember[];
  invites: AccountOrgInvite[];
  ssoConnections: AccountSsoConnection[];
  ssoDomains: AccountSsoDomain[];
  ssoPolicy: AccountSsoPolicy | null;
  onCreateOrg: (name: string) => Promise<void>;
  onSwitchOrg: (orgId: string) => Promise<void>;
  onUpdateOrg: (orgId: string, name: string) => Promise<void>;
  onDeleteOrg: (orgId: string) => Promise<void>;
  onRequestJoin: (orgId: string) => Promise<void>;
  onSaveRole: (role: string, permissions: string[]) => Promise<void>;
  onDeleteRole: (role: string) => Promise<void>;
  onRefreshPermissionGroup: (
    groupId: string,
  ) => Promise<AccountPermissionGroup>;
  onCreatePermissionGroup: (input: {
    name: string;
    description?: string;
    permissions: string[];
  }) => Promise<AccountPermissionGroup>;
  onUpdatePermissionGroup: (
    groupId: string,
    input: { name?: string; description?: string | null },
  ) => Promise<void>;
  onSetPermissionGroupPermissions: (
    groupId: string,
    permissions: string[],
  ) => Promise<void>;
  onDeletePermissionGroup: (groupId: string) => Promise<void>;
  onAddPermissionGroupMember: (
    groupId: string,
    userId: string,
  ) => Promise<void>;
  onRemovePermissionGroupMember: (
    groupId: string,
    userId: string,
  ) => Promise<void>;
  onInviteMember: (input: { email: string; role: string }) => Promise<void>;
  onRevokeInvite: (inviteId: string) => Promise<void>;
  onChangeMemberRole: (userId: string, role: string) => Promise<void>;
  onRemoveMember: (userId: string) => Promise<void>;
  onCreateSsoConnection: (input: {
    name: string;
    providerId: string;
    providerType: 'oidc' | 'saml';
    domain: string;
    issuer?: string;
    clientId?: string;
    clientSecret?: string;
    samlMetadataUrl?: string;
    defaultRole?: string;
  }) => Promise<void>;
  onDeleteSsoConnection: (providerId: string) => Promise<void>;
  onAddSsoDomain: (input: {
    domain: string;
    providerId?: string;
  }) => Promise<void>;
  onVerifySsoDomain: (input: {
    domain: string;
    token: string;
  }) => Promise<void>;
  onDeleteSsoDomain: (domain: string) => Promise<void>;
  onSetSsoRequired: (required: boolean) => Promise<void>;
};

export function AccountOrganizationSettingsSection(props: Props) {
  return (
    <>
      <AccountOrganizationSection
        orgId={props.session.orgId}
        orgs={props.session.orgs}
        isAdmin={props.isAdmin}
        canCreateOrg={props.canCreateOrg}
        canSwitchOrg={props.canSwitchOrg}
        joinCandidate={props.session.joinCandidate}
        pendingJoinRequest={props.session.pendingJoinRequest}
        busy={props.busy}
        onCreateOrg={props.onCreateOrg}
        onSwitchOrg={props.onSwitchOrg}
        onUpdateOrg={props.onUpdateOrg}
        onDeleteOrg={props.onDeleteOrg}
        onRequestJoin={props.onRequestJoin}
      />
      <FieldSeparator />
      <AccountPermissionGroupsSection
        groups={props.permissionGroups}
        catalog={props.permissionCatalog}
        members={props.members}
        isAdmin={props.isAdmin}
        busy={props.busy}
        onRefreshGroup={props.onRefreshPermissionGroup}
        onCreateGroup={props.onCreatePermissionGroup}
        onUpdateGroup={props.onUpdatePermissionGroup}
        onSetGroupPermissions={props.onSetPermissionGroupPermissions}
        onDeleteGroup={props.onDeletePermissionGroup}
        onAddMember={props.onAddPermissionGroupMember}
        onRemoveMember={props.onRemovePermissionGroupMember}
      />
      <FieldSeparator />
      <AccountRolesSection
        roles={props.session.roles}
        availableRoles={props.availableRoles}
        isAdmin={props.isAdmin}
        allowAdvancedEdit={
          props.session.isSystemAdmin === true ||
          props.session.isOperator === true
        }
        busy={props.busy}
        onSaveRole={props.onSaveRole}
        onDeleteRole={props.onDeleteRole}
      />
      <FieldSeparator />
      <AccountMembersSection
        members={props.members}
        invites={props.invites}
        currentUserId={props.session.user?.id ?? ''}
        availableRoles={['org_admin', 'org_member']}
        isAdmin={props.isAdmin}
        busy={props.busy}
        onInviteMember={props.onInviteMember}
        onRevokeInvite={props.onRevokeInvite}
        onChangeMemberRole={props.onChangeMemberRole}
        onRemoveMember={props.onRemoveMember}
      />
      {props.canManageSso ? (
        <>
          <FieldSeparator />
          <AccountSsoSection
            busy={props.busy}
            connections={props.ssoConnections}
            domains={props.ssoDomains}
            policy={props.ssoPolicy}
            onCreateConnection={props.onCreateSsoConnection}
            onDeleteConnection={props.onDeleteSsoConnection}
            onAddDomain={props.onAddSsoDomain}
            onVerifyDomain={props.onVerifySsoDomain}
            onDeleteDomain={props.onDeleteSsoDomain}
            onSetSsoRequired={props.onSetSsoRequired}
          />
        </>
      ) : null}
    </>
  );
}
