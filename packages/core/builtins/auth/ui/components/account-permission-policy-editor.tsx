import { useForm } from '@tanstack/react-form';
import { ArrowLeftIcon } from '@phosphor-icons/react';
import {
  isFieldInvalid,
  toFieldErrors,
} from '@agentos/core/client/lib/form-errors';
import { Badge } from '@agentos/ui/components/badge';
import { Button } from '@agentos/ui/components/button';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
} from '@agentos/ui/components/field';
import { Input } from '@agentos/ui/components/input';
import { Textarea } from '@agentos/ui/components/textarea';
import { useState } from 'react';

import type {
  AccountPermissionCatalogResource,
  AccountPermissionGroup,
} from '../lib/account-types';
import { AccountPermissionPolicyCatalog } from './account-permission-policy-catalog';
import {
  groupFormSchema,
  parsePermissionsInput,
  togglePermission,
  type GroupFormValues,
} from './account-permission-groups-helpers';

export type AccountPermissionPolicyEditorProps = {
  editing: AccountPermissionGroup | null;
  catalog: AccountPermissionCatalogResource[];
  disabled?: boolean;
  /** Remount key so create/edit sessions reset form state. */
  sessionKey: string;
  initialValues: GroupFormValues;
  initialSelectedActions: string[];
  initialShowAdvanced: boolean;
  onCancel: () => void;
  onCreateGroup: (input: {
    name: string;
    description?: string;
    permissions: string[];
  }) => Promise<AccountPermissionGroup>;
  onUpdateGroup: (
    groupId: string,
    input: { name?: string; description?: string | null },
  ) => Promise<void>;
  onSetGroupPermissions: (
    groupId: string,
    permissions: string[],
  ) => Promise<void>;
};

/**
 * Full-page permission policy editor (ticket 158) — catalog-driven grants,
 * not a dialog. Used from Auth Settings › Permissions.
 */
export function AccountPermissionPolicyEditor({
  editing,
  catalog,
  disabled = false,
  sessionKey,
  initialValues,
  initialSelectedActions,
  initialShowAdvanced,
  onCancel,
  onCreateGroup,
  onUpdateGroup,
  onSetGroupPermissions,
}: AccountPermissionPolicyEditorProps) {
  return (
    <EditorForm
      key={sessionKey}
      editing={editing}
      catalog={catalog}
      disabled={disabled}
      initialValues={initialValues}
      initialSelectedActions={initialSelectedActions}
      initialShowAdvanced={initialShowAdvanced}
      onCancel={onCancel}
      onCreateGroup={onCreateGroup}
      onUpdateGroup={onUpdateGroup}
      onSetGroupPermissions={onSetGroupPermissions}
    />
  );
}

function EditorForm({
  editing,
  catalog,
  disabled,
  initialValues,
  initialSelectedActions,
  initialShowAdvanced,
  onCancel,
  onCreateGroup,
  onUpdateGroup,
  onSetGroupPermissions,
}: Omit<AccountPermissionPolicyEditorProps, 'sessionKey'>) {
  const [editorError, setEditorError] = useState<string | null>(null);
  const [selectedActions, setSelectedActions] = useState(
    initialSelectedActions,
  );
  const [showAdvanced, setShowAdvanced] = useState(initialShowAdvanced);
  const [pending, setPending] = useState(false);

  const form = useForm({
    defaultValues: initialValues,
    validators: { onSubmit: groupFormSchema },
    onSubmit: async ({ value }) => {
      setEditorError(null);
      setPending(true);
      try {
        const fromCatalog = selectedActions;
        const fromAdvanced = showAdvanced
          ? parsePermissionsInput(value.advancedPermissions)
          : [];
        const permissions = [
          ...new Set([...fromCatalog, ...fromAdvanced]),
        ].sort();
        if (permissions.length === 0) {
          setEditorError('Select at least one catalog action (or paste ids)');
          return;
        }
        if (editing) {
          await onUpdateGroup(editing.id, {
            name: value.name.trim(),
            description: value.description.trim() || null,
          });
          await onSetGroupPermissions(editing.id, permissions);
        } else {
          await onCreateGroup({
            name: value.name.trim(),
            description: value.description.trim() || undefined,
            permissions,
          });
        }
        onCancel();
      } catch (err) {
        setEditorError(
          err instanceof Error ? err.message : 'Save permission group failed',
        );
      } finally {
        setPending(false);
      }
    },
  });

  const busy = disabled || pending;

  return (
    <FieldSet
      data-slot="permission-policy-editor"
      data-setting-entry="policy-editor"
      className="gap-0"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-fit -ml-2"
            disabled={busy}
            onClick={onCancel}
            data-slot="permission-policy-back"
          >
            <ArrowLeftIcon className="size-3.5" aria-hidden />
            All groups
          </Button>
          <div>
            <FieldLegend>
              {editing ? 'Edit permission group' : 'Create permission group'}
            </FieldLegend>
            <FieldDescription>
              Build a policy from the extension catalog, then assign the group
              to members from the list
            </FieldDescription>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={() => void form.handleSubmit()}
            data-slot="permission-policy-save"
          >
            {editing ? 'Save group' : 'Create group'}
          </Button>
        </div>
      </div>

      {editorError ? (
        <div className="mb-4">
          <FieldError>{editorError}</FieldError>
        </div>
      ) : null}

      <form
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void form.handleSubmit();
        }}
      >
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <form.Field name="name">
              {(field) => {
                const invalid = isFieldInvalid(field.state.meta);
                return (
                  <Field data-invalid={invalid || undefined}>
                    <FieldLabel htmlFor={field.name}>Name</FieldLabel>
                    <Input
                      id={field.name}
                      value={field.state.value}
                      disabled={busy}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      placeholder="e.g. Reviewers"
                      data-slot="permission-group-name"
                    />
                    {invalid ? (
                      <FieldError
                        errors={toFieldErrors(field.state.meta.errors)}
                      />
                    ) : null}
                  </Field>
                );
              }}
            </form.Field>

            <form.Field name="description">
              {(field) => (
                <Field>
                  <FieldLabel htmlFor={field.name}>Description</FieldLabel>
                  <Input
                    id={field.name}
                    value={field.state.value}
                    disabled={busy}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    placeholder="Optional summary for admins"
                  />
                </Field>
              )}
            </form.Field>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <FieldLabel className="mb-0">Selected grants</FieldLabel>
              <Badge
                variant="secondary"
                data-slot="permission-group-grant-count"
              >
                {selectedActions.length}
              </Badge>
            </div>
            {selectedActions.length === 0 ? (
              <FieldDescription>
                Pick actions from the catalog. Grants apply to members assigned
                to this group
              </FieldDescription>
            ) : (
              <ul className="flex flex-wrap gap-1.5">
                {selectedActions.map((permission) => (
                  <li key={permission}>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      className="h-auto gap-1 px-1.5 py-0.5 font-mono text-[11px]"
                      data-slot="permission-group-grant-chip"
                      aria-label={`Remove ${permission}`}
                      onClick={() =>
                        setSelectedActions((prev) =>
                          togglePermission(prev, permission, false),
                        )
                      }
                    >
                      {permission}
                      <span aria-hidden className="text-muted-foreground">
                        ×
                      </span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto px-0"
              onClick={() => setShowAdvanced((v) => !v)}
            >
              {showAdvanced ? 'Hide advanced paste' : 'Advanced paste'}
            </Button>
            {showAdvanced ? (
              <form.Field name="advancedPermissions">
                {(field) => (
                  <Field className="mt-2">
                    <FieldLabel htmlFor={field.name}>
                      Extra permission ids
                    </FieldLabel>
                    <FieldDescription>
                      For ids not yet in the catalog. Comma or newline separated
                    </FieldDescription>
                    <Textarea
                      id={field.name}
                      value={field.state.value}
                      disabled={busy}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      placeholder="custom.resource.action"
                      rows={3}
                      className="mt-1 font-mono text-xs"
                    />
                  </Field>
                )}
              </form.Field>
            ) : null}
          </div>
        </div>

        <FieldSeparator />

        <div className="flex min-h-[28rem] flex-col gap-3">
          <div>
            <h3 className="text-sm font-medium">Permission catalog</h3>
            <FieldDescription>
              Browse every declared resource and toggle the actions this group
              should grant
            </FieldDescription>
          </div>
          <AccountPermissionPolicyCatalog
            catalog={catalog}
            selected={selectedActions}
            disabled={busy}
            onSelectedChange={setSelectedActions}
          />
        </div>
      </form>
    </FieldSet>
  );
}
