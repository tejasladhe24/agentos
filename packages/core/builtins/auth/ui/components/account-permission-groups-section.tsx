import { useMemo, useState } from 'react';
import {
  MagnifyingGlassIcon,
  PlusIcon,
  UsersIcon,
} from '@phosphor-icons/react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@agentos/ui/components/alert-dialog';
import { Button } from '@agentos/ui/components/button';
import {
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLegend,
  FieldSet,
} from '@agentos/ui/components/field';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@agentos/ui/components/input-group';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@agentos/ui/components/table';

import type { AccountPermissionGroup } from '../lib/account-types';
import { AccountPermissionGroupEditorDialog } from './account-permission-group-editor-dialog';
import { AccountPermissionGroupMembersDialog } from './account-permission-group-members-dialog';
import {
  formatPermissionsSummary,
  type AccountPermissionGroupsSectionProps,
  type GroupFormValues,
} from './account-permission-groups-helpers';

export type { AccountPermissionGroupsSectionProps };

export function AccountPermissionGroupsSection({
  groups,
  catalog,
  members,
  isAdmin = false,
  busy = false,
  onRefreshGroup,
  onCreateGroup,
  onUpdateGroup,
  onSetGroupPermissions,
  onDeleteGroup,
  onAddMember,
  onRemoveMember,
}: AccountPermissionGroupsSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<AccountPermissionGroup | null>(null);
  const [editorSessionKey, setEditorSessionKey] = useState('create');
  const [editorValues, setEditorValues] = useState<GroupFormValues>({
    name: '',
    description: '',
    resource: catalog[0]?.resource ?? '',
    advancedPermissions: '',
  });
  const [editorSelectedActions, setEditorSelectedActions] = useState<string[]>(
    [],
  );
  const [editorShowAdvanced, setEditorShowAdvanced] = useState(false);

  const [membersOpen, setMembersOpen] = useState(false);
  const [membersGroup, setMembersGroup] =
    useState<AccountPermissionGroup | null>(null);

  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? groups.filter(
          (g) =>
            g.name.toLowerCase().includes(q) ||
            (g.description ?? '').toLowerCase().includes(q) ||
            (g.permissions ?? []).some((p) => p.toLowerCase().includes(q)),
        )
      : groups;
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  }, [groups, searchQuery]);

  function openCreate() {
    setEditing(null);
    setEditorShowAdvanced(false);
    setEditorSelectedActions([]);
    setEditorValues({
      name: '',
      description: '',
      resource: catalog[0]?.resource ?? '',
      advancedPermissions: '',
    });
    setEditorSessionKey(`create-${Date.now()}`);
    setEditorOpen(true);
  }

  async function openEdit(group: AccountPermissionGroup) {
    setPending(true);
    try {
      const detail = await onRefreshGroup(group.id);
      setEditing(detail);
      const perms = detail.permissions ?? [];
      const matchedResource =
        catalog.find((r) => r.actions.some((a) => perms.includes(a.permission)))
          ?.resource ??
        catalog[0]?.resource ??
        '';
      const resourceActions =
        catalog.find((r) => r.resource === matchedResource)?.actions ?? [];
      const selected = resourceActions
        .filter((a) => perms.includes(a.permission))
        .map((a) => a.permission);
      const leftovers = perms.filter((p) => !selected.includes(p));
      setEditorSelectedActions(selected);
      setEditorShowAdvanced(leftovers.length > 0);
      setEditorValues({
        name: detail.name,
        description: detail.description ?? '',
        resource: matchedResource,
        advancedPermissions: leftovers.join(', '),
      });
      setEditorSessionKey(`edit-${detail.id}-${Date.now()}`);
      setEditorOpen(true);
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Failed to load group',
      );
    } finally {
      setPending(false);
    }
  }

  async function openMembers(group: AccountPermissionGroup) {
    setPending(true);
    try {
      const detail = await onRefreshGroup(group.id);
      setMembersGroup(detail);
      setMembersOpen(true);
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Failed to load members',
      );
    } finally {
      setPending(false);
    }
  }

  async function handleDelete() {
    if (!deletingId) return;
    setPending(true);
    setLocalError(null);
    try {
      await onDeleteGroup(deletingId);
      setDeletingId(null);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setPending(false);
    }
  }

  const disabled = busy || pending;

  return (
    <FieldSet
      data-slot="account-permission-groups"
      data-setting-entry="permission-groups"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <FieldLegend>Permission groups</FieldLegend>
          <FieldDescription>
            Grant product access by picking catalog resources and actions, then
            assign groups to members. Membership roles stay fixed (
            <span className="font-medium text-foreground">org_admin</span> /{' '}
            <span className="font-medium text-foreground">org_member</span>).
          </FieldDescription>
        </div>
        {isAdmin ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled || catalog.length === 0}
            data-slot="create-permission-group-trigger"
            onClick={openCreate}
          >
            <PlusIcon className="size-3.5" aria-hidden />
            Create group
          </Button>
        ) : null}
      </div>

      {localError ? <FieldError>{localError}</FieldError> : null}

      <FieldGroup>
        {groups.length === 0 ? (
          <FieldDescription>
            {isAdmin
              ? 'No permission groups yet. Create one to grant product permissions beyond org_member defaults.'
              : 'No permission groups in this organization.'}
          </FieldDescription>
        ) : (
          <div className="flex flex-col gap-3">
            <InputGroup className="max-w-xs">
              <InputGroupInput
                placeholder="Search groups…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search permission groups"
                data-slot="permission-groups-search"
              />
              <InputGroupAddon>
                <MagnifyingGlassIcon
                  className="size-4 shrink-0 opacity-50"
                  aria-hidden
                />
              </InputGroupAddon>
            </InputGroup>

            <Table data-slot="permission-groups-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Permissions</TableHead>
                  <TableHead className="w-28">Members</TableHead>
                  {isAdmin ? (
                    <TableHead className="w-40 text-right">Actions</TableHead>
                  ) : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredGroups.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={isAdmin ? 4 : 3}>
                      No matching groups.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredGroups.map((group) => (
                    <TableRow key={group.id}>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <span className="font-medium">{group.name}</span>
                          {group.description ? (
                            <span className="text-xs text-muted-foreground">
                              {group.description}
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {formatPermissionsSummary(group.permissions ?? [])}
                      </TableCell>
                      <TableCell>
                        {(group.memberUserIds ?? []).length}
                      </TableCell>
                      {isAdmin ? (
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={disabled}
                              onClick={() => void openMembers(group)}
                            >
                              <UsersIcon className="size-3.5" aria-hidden />
                              Members
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={disabled}
                              onClick={() => void openEdit(group)}
                            >
                              Edit
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={disabled}
                              onClick={() => setDeletingId(group.id)}
                            >
                              Delete
                            </Button>
                          </div>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </FieldGroup>

      <AccountPermissionGroupEditorDialog
        open={editorOpen}
        editing={editing}
        catalog={catalog}
        disabled={disabled}
        sessionKey={editorSessionKey}
        initialValues={editorValues}
        initialSelectedActions={editorSelectedActions}
        initialShowAdvanced={editorShowAdvanced}
        onOpenChange={(open) => {
          setEditorOpen(open);
          if (!open) setEditing(null);
        }}
        onCreateGroup={onCreateGroup}
        onUpdateGroup={onUpdateGroup}
        onSetGroupPermissions={onSetGroupPermissions}
      />

      <AccountPermissionGroupMembersDialog
        key={membersGroup?.id ?? 'closed'}
        open={membersOpen}
        group={membersGroup}
        members={members}
        disabled={disabled}
        onOpenChange={(open) => {
          setMembersOpen(open);
          if (!open) setMembersGroup(null);
        }}
        onRefreshGroup={onRefreshGroup}
        onAddMember={onAddMember}
        onRemoveMember={onRemoveMember}
      />

      <AlertDialog
        open={deletingId !== null}
        onOpenChange={(open) => {
          if (!open) setDeletingId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete permission group?</AlertDialogTitle>
            <AlertDialogDescription>
              Members lose these product grants immediately. This cannot be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={disabled}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={disabled}
              onClick={() => void handleDelete()}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </FieldSet>
  );
}
