import { useMemo, useState } from 'react';
import { MagnifyingGlassIcon } from '@phosphor-icons/react';
import { Button } from '@agentos/ui/components/button';
import { Checkbox } from '@agentos/ui/components/checkbox';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
} from '@agentos/ui/components/field';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@agentos/ui/components/input-group';

import type { AccountPermissionCatalogResource } from '../lib/account-types';
import {
  resourceSelectionState,
  setResourcePermissions,
  togglePermission,
} from './account-permission-groups-helpers';

export type AccountPermissionPolicyCatalogProps = {
  catalog: AccountPermissionCatalogResource[];
  selected: string[];
  disabled?: boolean;
  onSelectedChange: (next: string[]) => void;
};

/**
 * Catalog browser for a permission group policy.
 * Layout follows shadcn Field + Checkbox composition
 * (FieldSet → FieldGroup → horizontal Field + FieldContent).
 */
export function AccountPermissionPolicyCatalog({
  catalog,
  selected,
  disabled = false,
  onSelectedChange,
}: AccountPermissionPolicyCatalogProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter((resource) => {
      if (resource.label.toLowerCase().includes(q)) return true;
      if (resource.resource.toLowerCase().includes(q)) return true;
      if (resource.extensionId.toLowerCase().includes(q)) return true;
      return resource.actions.some(
        (a) =>
          a.label.toLowerCase().includes(q) ||
          a.permission.toLowerCase().includes(q),
      );
    });
  }, [catalog, query]);

  if (catalog.length === 0) {
    return (
      <FieldDescription data-slot="policy-catalog-empty">
        No catalog resources available. Enable extensions that declare
        permissions in meta.json
      </FieldDescription>
    );
  }

  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-4"
      data-slot="policy-catalog"
    >
      <InputGroup className="max-w-md shrink-0">
        <InputGroupInput
          placeholder="Search resources or actions…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search permission catalog"
          data-slot="policy-catalog-search"
        />
        <InputGroupAddon>
          <MagnifyingGlassIcon
            className="size-4 shrink-0 opacity-50"
            aria-hidden
          />
        </InputGroupAddon>
      </InputGroup>

      {filtered.length === 0 ? (
        <FieldDescription>No resources match “{query.trim()}”</FieldDescription>
      ) : (
        <FieldGroup className="min-h-0 flex-1 gap-6 overflow-y-auto">
          {filtered.map((resource, index) => {
            const state = resourceSelectionState(selected, resource);
            return (
              <div key={resource.resource}>
                {index > 0 ? <FieldSeparator className="mb-6" /> : null}
                <FieldSet
                  data-slot="policy-catalog-resource"
                  data-resource={resource.resource}
                  disabled={disabled || undefined}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <FieldLegend variant="label">{resource.label}</FieldLegend>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={disabled || state.total === 0}
                      data-slot="policy-catalog-resource-toggle"
                      onClick={() =>
                        onSelectedChange(
                          setResourcePermissions(
                            selected,
                            resource,
                            !state.all,
                          ),
                        )
                      }
                    >
                      {state.all ? 'Clear' : 'Select all'}
                    </Button>
                  </div>
                  <FieldGroup
                    data-slot="checkbox-group"
                    className="gap-3 flex flex-col"
                  >
                    {resource.actions.map((action) => {
                      const checked = selected.includes(action.permission);
                      const id = `perm-${action.permission.replace(/\./g, '-')}`;
                      return (
                        <Field
                          key={action.permission}
                          orientation="horizontal"
                          data-disabled={disabled || undefined}
                        >
                          <Checkbox
                            id={id}
                            checked={checked}
                            disabled={disabled}
                            onCheckedChange={(next) =>
                              onSelectedChange(
                                togglePermission(
                                  selected,
                                  action.permission,
                                  next === true,
                                ),
                              )
                            }
                          />
                          <FieldContent>
                            <FieldLabel htmlFor={id} className="font-normal">
                              {action.label}
                            </FieldLabel>
                            <FieldDescription className="font-mono text-[11px]">
                              {action.permission}
                            </FieldDescription>
                          </FieldContent>
                        </Field>
                      );
                    })}
                  </FieldGroup>
                  <FieldDescription className="mt-2 text-right">
                    {state.checked}/{state.total} actions selected
                  </FieldDescription>
                </FieldSet>
              </div>
            );
          })}
        </FieldGroup>
      )}
    </div>
  );
}
