import { FieldSeparator } from '@agentos/ui/components/field';
import { AccountMembersSection } from './account-members-section';
import { AccountOrganizationSection } from './account-organization-section';
import { AccountRolesSection } from './account-roles-section';
import type {
  AccountOrgInvite,
  AccountOrgMember,
  AccountRoleEntry,
  AccountSessionView,
} from '../lib/account-types';

type Props = {
  session: AccountSessionView;
  isAdmin: boolean;
  canCreateOrg: boolean;
  canSwitchOrg: boolean;
  busy: boolean;
  availableRoles: AccountRoleEntry[];
  members: AccountOrgMember[];
  invites: AccountOrgInvite[];
  onCreateOrg: (name: string) => Promise<void>;
  onSwitchOrg: (orgId: string) => Promise<void>;
  onUpdateOrg: (orgId: string, name: string) => Promise<void>;
  onDeleteOrg: (orgId: string) => Promise<void>;
  onRequestJoin: (orgId: string) => Promise<void>;
  onSaveRole: (role: string, permissions: string[]) => Promise<void>;
  onDeleteRole: (role: string) => Promise<void>;
  onInviteMember: (input: { email: string; role: string }) => Promise<void>;
  onRevokeInvite: (inviteId: string) => Promise<void>;
  onChangeMemberRole: (userId: string, role: string) => Promise<void>;
  onRemoveMember: (userId: string) => Promise<void>;
  onImpersonate?: (userId: string) => Promise<void>;
  canImpersonateMember?: (member: AccountOrgMember) => boolean;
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
        onImpersonate={props.onImpersonate}
        canImpersonateMember={props.canImpersonateMember}
      />
    </>
  );
}
