import { Button } from '@agentos/ui/components/button';
import { Checkbox } from '@agentos/ui/components/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@agentos/ui/components/dialog';
import { FieldDescription, FieldError } from '@agentos/ui/components/field';
import { useState } from 'react';

import type {
  AccountOrgMember,
  AccountPermissionGroup,
} from '../lib/account-types';
import { formatAccountLabel } from '../lib/format-account-label';
import { isOrgAdminMembership } from './account-permission-groups-helpers';

export type AccountPermissionGroupMembersDialogProps = {
  open: boolean;
  group: AccountPermissionGroup | null;
  members: AccountOrgMember[];
  disabled?: boolean;
  onOpenChange: (open: boolean) => void;
  onRefreshGroup: (groupId: string) => Promise<AccountPermissionGroup>;
  onAddMember: (groupId: string, userId: string) => Promise<void>;
  onRemoveMember: (groupId: string, userId: string) => Promise<void>;
};

export function AccountPermissionGroupMembersDialog({
  open,
  group,
  members,
  disabled = false,
  onOpenChange,
  onRefreshGroup,
  onAddMember,
  onRemoveMember,
}: AccountPermissionGroupMembersDialogProps) {
  const [membersError, setMembersError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [current, setCurrent] = useState<AccountPermissionGroup | null>(group);

  const busy = disabled || pending;
  const active = current ?? group;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setMembersError(null);
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-md" data-slot="permission-group-members">
        <DialogHeader>
          <DialogTitle>Members — {active?.name ?? 'Group'}</DialogTitle>
          <DialogDescription>
            Assign org members to this group. Org admins already have broad
            access via role defaults (*)
          </DialogDescription>
        </DialogHeader>
        {membersError ? <FieldError>{membersError}</FieldError> : null}
        <div className="flex max-h-80 flex-col gap-2 overflow-y-auto">
          {members.length === 0 ? (
            <FieldDescription>No org members</FieldDescription>
          ) : (
            members.map((member) => {
              const assigned = (active?.memberUserIds ?? []).includes(
                member.userId,
              );
              const adminish = isOrgAdminMembership(member.role);
              return (
                <label
                  key={member.userId}
                  className="flex items-start gap-2 rounded-md border border-border/60 p-2 text-sm"
                >
                  <Checkbox
                    checked={assigned}
                    disabled={busy || !active}
                    onCheckedChange={(next) => {
                      if (!active) return;
                      void (async () => {
                        setMembersError(null);
                        setPending(true);
                        try {
                          if (next === true) {
                            await onAddMember(active.id, member.userId);
                          } else {
                            await onRemoveMember(active.id, member.userId);
                          }
                          const detail = await onRefreshGroup(active.id);
                          setCurrent(detail);
                        } catch (err) {
                          setMembersError(
                            err instanceof Error
                              ? err.message
                              : 'Update member failed',
                          );
                        } finally {
                          setPending(false);
                        }
                      })();
                    }}
                  />
                  <span>
                    <span className="font-medium">
                      {member.name || member.email}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {member.email} · {formatAccountLabel(member.role)}
                      {adminish ? ' (all-access via role)' : ''}
                    </span>
                  </span>
                </label>
              );
            })
          )}
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
