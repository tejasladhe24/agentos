import { ArrowCounterClockwiseIcon, PlusIcon } from '@phosphor-icons/react';
import { Button } from '@agentos/ui/components/button';
import { Input } from '@agentos/ui/components/input';

export type SecretsToolbarProps = {
  filter: string;
  onFilterChange: (value: string) => void;
  canCreate: boolean;
  onCreate: () => void;
  onRefresh: () => void;
  busy?: boolean;
};

export function SecretsToolbar({
  filter,
  onFilterChange,
  canCreate,
  onCreate,
  onRefresh,
  busy = false,
}: SecretsToolbarProps) {
  return (
    <div
      className="flex items-center gap-2"
      data-slot="secrets-toolbar"
    >
      <Input
        className="min-w-0 flex-1"
        placeholder="Filter by key prefix…"
        value={filter}
        onChange={(event) => onFilterChange(event.target.value)}
        autoComplete="off"
        aria-label="Filter secrets by key"
      />
      <div className="flex shrink-0 items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          onClick={onRefresh}
          disabled={busy}
          aria-label="Refresh secrets"
        >
          <ArrowCounterClockwiseIcon className="size-4" aria-hidden />
        </Button>
        {canCreate ? (
          <Button
            type="button"
            size="icon-sm"
            onClick={onCreate}
            disabled={busy}
            aria-label="Create secret"
          >
            <PlusIcon className="size-4" aria-hidden />
          </Button>
        ) : null}
      </div>
    </div>
  );
}
