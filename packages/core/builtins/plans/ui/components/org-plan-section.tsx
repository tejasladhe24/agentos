import { useEffect, useState } from 'react';
import { useHostJson } from '@agentos/core/client';
import {
  FieldDescription,
  FieldLegend,
  FieldSet,
} from '@agentos/ui/components/field';
import { LoadingState } from '@agentos/ui/components/loading-state';
import { cn } from '@agentos/ui/lib/utils';

type PlanLimits = {
  seats?: number;
  storageBytes?: number;
  aiSpendCentsPerMonth?: number;
  emailPerMonth?: number;
  smsPerMonth?: number;
};

type Plan = {
  id: string;
  name: string;
  extensions: string[];
  limits: PlanLimits;
};

type ComparisonResponse = {
  orgId: string;
  currentPlanId: string;
  plansDisabled: boolean;
  plans: Plan[];
  usage: {
    seatsUsed: number;
    storageBytesUsed: number;
    aiSpendCentsUsed: number;
    period: string;
  };
};

function formatSeats(value: number | undefined): string {
  if (typeof value !== 'number' || value <= 0) return 'Unlimited';
  return value.toLocaleString();
}

function formatBytes(value: number | undefined): string {
  if (typeof value !== 'number' || value <= 0) return 'Unlimited';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let n = value;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i += 1;
  }
  const digits = i === 0 ? 0 : n >= 10 ? 0 : 1;
  return `${n.toFixed(digits)} ${units[i]}`;
}

function formatUsdCentsLimit(cents: number | undefined): string {
  if (typeof cents !== 'number' || cents <= 0) return 'Unlimited';
  return `$${(cents / 100).toFixed(2)}`;
}

function formatUsdCentsUsed(cents: number): string {
  return `$${(Math.max(0, cents) / 100).toFixed(2)}`;
}

function formatBytesUsed(bytes: number): string {
  if (bytes <= 0) return '0 B';
  return formatBytes(bytes);
}

function formatUsedLimit(
  usedLabel: string,
  limitLabel: string,
  isCurrent: boolean,
): string {
  if (isCurrent) return `${usedLabel} / ${limitLabel}`;
  return limitLabel;
}

export function OrgPlanSection() {
  const hostJson = useHostJson();
  const [data, setData] = useState<ComparisonResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      const res = await hostJson<ComparisonResponse>(
        '/comparison',
        undefined,
        'Failed to load plan comparison',
      );
      if (cancelled) return;
      if (!res.ok || !res.data) {
        setError(res.error ?? 'Failed to load plan comparison');
        setData(null);
      } else {
        setError(null);
        setData(res.data);
      }
      setLoading(false);
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [hostJson]);

  if (loading && !data) {
    return <LoadingState>Loading plan…</LoadingState>;
  }

  if (error || !data) {
    return (
      <FieldSet data-setting-entry="org-plan-view">
        <FieldLegend>Your plan</FieldLegend>
        <FieldDescription>
          {error ?? 'Unable to load plan details.'}
        </FieldDescription>
      </FieldSet>
    );
  }

  if (data.plansDisabled) {
    return (
      <FieldSet data-setting-entry="org-plan-view">
        <FieldLegend>Your plan</FieldLegend>
        <FieldDescription>
          Per-org plans are not used in single-organization deployments.
        </FieldDescription>
      </FieldSet>
    );
  }

  const current =
    data.plans.find((p) => p.id === data.currentPlanId) ?? data.plans[0];
  const plans = data.plans;
  const usage = data.usage;

  const rows: Array<{
    key: string;
    label: string;
    cell: (plan: Plan, isCurrent: boolean) => string;
  }> = [
    {
      key: 'seats',
      label: 'Seats',
      cell: (plan, isCurrent) =>
        formatUsedLimit(
          usage.seatsUsed.toLocaleString(),
          formatSeats(plan.limits.seats),
          isCurrent,
        ),
    },
    {
      key: 'storage',
      label: 'Storage',
      cell: (plan, isCurrent) =>
        formatUsedLimit(
          formatBytesUsed(usage.storageBytesUsed),
          formatBytes(plan.limits.storageBytes),
          isCurrent,
        ),
    },
    {
      key: 'ai',
      label: 'AI spend / month',
      cell: (plan, isCurrent) =>
        formatUsedLimit(
          formatUsdCentsUsed(usage.aiSpendCentsUsed),
          formatUsdCentsLimit(plan.limits.aiSpendCentsPerMonth),
          isCurrent,
        ),
    },
  ];

  return (
    <FieldSet data-setting-entry="org-plan-view">
      <FieldLegend>{current?.name ?? 'Your plan'}</FieldLegend>
      <FieldDescription>
        Compare plan limits. Your current plan shows usage for period{' '}
        <code>{usage.period}</code>.
      </FieldDescription>

      <div className="mt-4 overflow-x-auto">
        {/* agentos-allow-native: semantic feature×plan comparison matrix (ticket 177) */}
        <table className="w-full min-w-[28rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-border">
              <th
                scope="col"
                className="text-muted-foreground px-3 py-2 text-left font-medium"
              >
                Feature
              </th>
              {plans.map((plan) => {
                const isCurrent = plan.id === data.currentPlanId;
                return (
                  <th
                    key={plan.id}
                    scope="col"
                    className={cn(
                      'px-3 py-2 text-left font-medium',
                      isCurrent && 'bg-muted/50 text-foreground',
                    )}
                  >
                    {plan.name}
                    {isCurrent ? (
                      <span className="text-muted-foreground ml-1 font-normal">
                        (current)
                      </span>
                    ) : null}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-b border-border/70">
                <th
                  scope="row"
                  className="text-muted-foreground px-3 py-2 text-left font-medium"
                >
                  {row.label}
                </th>
                {plans.map((plan) => {
                  const isCurrent = plan.id === data.currentPlanId;
                  return (
                    <td
                      key={`${plan.id}-${row.key}`}
                      className={cn(
                        'px-3 py-2 tabular-nums',
                        isCurrent && 'bg-muted/50 font-medium',
                      )}
                    >
                      {row.cell(plan, isCurrent)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {current ? (
        <FieldDescription className="mt-4">
          Included extensions on {current.name}:{' '}
          {current.extensions.length === 0
            ? 'all deployment-enabled extensions'
            : current.extensions.join(', ')}
        </FieldDescription>
      ) : null}
    </FieldSet>
  );
}
