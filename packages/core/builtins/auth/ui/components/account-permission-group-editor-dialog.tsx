import { useForm } from '@tanstack/react-form';
import {
  isFieldInvalid,
  toFieldErrors,
} from '@agentos/core/client/lib/form-errors';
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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@agentos/ui/components/field';
import { Input } from '@agentos/ui/components/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@agentos/ui/components/select';
import { Textarea } from '@agentos/ui/components/textarea';
import { useState } from 'react';

import type {
  AccountPermissionCatalogResource,
  AccountPermissionGroup,
} from '../lib/account-types';
import {
  groupFormSchema,
  parsePermissionsInput,
  type GroupFormValues,
} from './account-permission-groups-helpers';

export type AccountPermissionGroupEditorDialogProps = {
  open: boolean;
  editing: AccountPermissionGroup | null;
  catalog: AccountPermissionCatalogResource[];
  disabled?: boolean;
  /** Remount key so create/edit sessions reset form state. */
  sessionKey: string;
  initialValues: GroupFormValues;
  initialSelectedActions: string[];
  initialShowAdvanced: boolean;
  onOpenChange: (open: boolean) => void;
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

function EditorForm({
  editing,
  catalog,
  disabled,
  initialValues,
  initialSelectedActions,
  initialShowAdvanced,
  onOpenChange,
  onCreateGroup,
  onUpdateGroup,
  onSetGroupPermissions,
}: Omit<AccountPermissionGroupEditorDialogProps, 'open' | 'sessionKey'>) {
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
          setEditorError('Select at least one action (or paste permissions)');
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
        onOpenChange(false);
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
  const resourceEntry = catalog.find(
    (r) => r.resource === form.state.values.resource,
  );

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void form.handleSubmit();
      }}
    >
      {editorError ? <FieldError>{editorError}</FieldError> : null}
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
              />
              {invalid ? (
                <FieldError errors={toFieldErrors(field.state.meta.errors)} />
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
              placeholder="Optional"
            />
          </Field>
        )}
      </form.Field>
      <form.Field name="resource">
        {(field) => (
          <Field>
            <FieldLabel>Resource</FieldLabel>
            <Select
              value={field.state.value}
              disabled={busy || catalog.length === 0}
              onValueChange={(v) => {
                field.handleChange(v ?? '');
                setSelectedActions([]);
              }}
            >
              <SelectTrigger data-slot="permission-group-resource">
                <SelectValue placeholder="Select resource" />
              </SelectTrigger>
              <SelectContent>
                {catalog.map((r) => (
                  <SelectItem key={r.resource} value={r.resource}>
                    {r.label} ({r.resource})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
      </form.Field>
      {resourceEntry ? (
        <Field>
          <FieldLabel>Actions</FieldLabel>
          <FieldDescription>
            Effective ids use resource.action (for example files.read).
          </FieldDescription>
          <div className="mt-2 flex flex-col gap-2">
            {resourceEntry.actions.map((action) => {
              const checked = selectedActions.includes(action.permission);
              return (
                <label
                  key={action.permission}
                  className="flex items-start gap-2 text-sm"
                >
                  <Checkbox
                    checked={checked}
                    disabled={busy}
                    onCheckedChange={(next) => {
                      setSelectedActions((prev) =>
                        next === true
                          ? [...prev, action.permission]
                          : prev.filter((p) => p !== action.permission),
                      );
                    }}
                  />
                  <span>
                    <span className="font-medium">{action.label}</span>
                    <span className="block text-xs text-muted-foreground">
                      {action.permission}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </Field>
      ) : (
        <FieldDescription>
          No catalog resources available. Enable extensions that declare
          permissions in meta.json.
        </FieldDescription>
      )}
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
                <Textarea
                  id={field.name}
                  value={field.state.value}
                  disabled={busy}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  placeholder="comma or newline separated"
                  rows={3}
                />
              </Field>
            )}
          </form.Field>
        ) : null}
      </div>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => onOpenChange(false)}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {editing ? 'Save group' : 'Create group'}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function AccountPermissionGroupEditorDialog(
  props: AccountPermissionGroupEditorDialogProps,
) {
  const { open, editing, sessionKey, onOpenChange } = props;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" data-slot="permission-group-editor">
        <DialogHeader>
          <DialogTitle>
            {editing ? 'Edit permission group' : 'Create permission group'}
          </DialogTitle>
          <DialogDescription>
            Pick a catalog resource and the actions this group should grant.
          </DialogDescription>
        </DialogHeader>
        {open ? <EditorForm key={sessionKey} {...props} /> : null}
      </DialogContent>
    </Dialog>
  );
}
