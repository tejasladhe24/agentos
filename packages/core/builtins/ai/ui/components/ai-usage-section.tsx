import { useEffect, useState } from 'react';
import {
  useHostApi,
  useHostJson,
  useHostNotifications,
} from '@agentos/core/client';
import { Button } from '@agentos/ui/components/button';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@agentos/ui/components/field';
import { LoadingState } from '@agentos/ui/components/loading-state';

type UsageResponse = {
  orgId: string;
  period: string;
  limitsDisabled: boolean;
  limit: number | null;
  platformTokens: number;
  orgTokens: number;
  platformSpendCents: number;
  orgSpendCents: number;
};

type AllUsageResponse = {
  period: string;
  limitsDisabled: boolean;
  orgs: Array<{
    orgId: string;
    planId: string;
    limit: number | null;
    platformTokens: number;
    orgTokens: number;
    platformSpendCents: number;
    orgSpendCents: number;
  }>;
};

function formatUsdCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export function AiOrgUsageSection() {
  const hostJson = useHostJson();
  const [data, setData] = useState<UsageResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const res = await hostJson<UsageResponse>(
        '/usage',
        undefined,
        'Failed to load usage',
      );
      if (cancelled) return;
      if (!res.ok || !res.data) {
        setError(res.error ?? 'Failed to load usage');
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

  if (loading) return <LoadingState>Loading usage…</LoadingState>;

  return (
    <FieldSet data-setting-entry="ai-usage">
      <FieldLegend>Usage this period</FieldLegend>
      {error || !data ? (
        <FieldDescription>{error ?? 'Usage unavailable.'}</FieldDescription>
      ) : (
        <FieldGroup className="gap-3">
          <FieldDescription>
            Period <code>{data.period}</code>
            {data.limitsDisabled
              ? ' · limits off (single-org deployment)'
              : null}
          </FieldDescription>
          <Field>
            <FieldLabel>Platform AI spend</FieldLabel>
            <FieldDescription>
              {formatUsdCents(data.platformSpendCents ?? 0)}
              {typeof data.limit === 'number'
                ? ` / ${formatUsdCents(data.limit)}`
                : ' (no plan limit)'}
              {' · '}
              {data.platformTokens.toLocaleString()} tokens
            </FieldDescription>
          </Field>
          <Field>
            <FieldLabel>Org BYOK spend</FieldLabel>
            <FieldDescription>
              {formatUsdCents(data.orgSpendCents ?? 0)} ·{' '}
              {data.orgTokens.toLocaleString()} tokens (not limited by platform)
            </FieldDescription>
          </Field>
        </FieldGroup>
      )}
    </FieldSet>
  );
}

export function AiOperatorUsageSection() {
  const api = useHostApi();
  const hostJson = useHostJson();
  const notifications = useHostNotifications();
  const [data, setData] = useState<AllUsageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const res = await hostJson<AllUsageResponse>(
        '/usage/all',
        undefined,
        'Failed to load usage',
      );
      if (cancelled) return;
      if (!res.ok || !res.data) {
        setError(res.error ?? 'Failed to load usage');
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

  async function downloadCsv() {
    setExporting(true);
    try {
      const res = await api.fetch('/usage/export');
      if (!res.ok) {
        void notifications.show('Export failed', 'error');
        return;
      }
      const blob = new Blob([res.body], { type: 'text/csv;charset=utf-8' });
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = `usage-${data?.period ?? 'export'}.csv`;
      a.click();
      URL.revokeObjectURL(href);
      void notifications.show('Usage CSV downloaded', 'success');
    } finally {
      setExporting(false);
    }
  }

  if (loading) return <LoadingState>Loading org usage…</LoadingState>;

  return (
    <FieldSet data-setting-entry="ai-usage-export">
      <FieldLegend>AI usage across orgs</FieldLegend>
      {error || !data ? (
        <FieldDescription>{error ?? 'Usage unavailable.'}</FieldDescription>
      ) : (
        <FieldGroup className="gap-3">
          <FieldDescription>
            Period <code>{data.period}</code>
            {data.limitsDisabled ? ' · limits off' : null}
          </FieldDescription>
          {data.orgs.length === 0 ? (
            <FieldDescription>No org plan assignments yet.</FieldDescription>
          ) : (
            data.orgs.map((row) => (
              <Field key={row.orgId}>
                <FieldLabel>
                  <code>{row.orgId}</code>
                </FieldLabel>
                <FieldDescription>
                  Plan {row.planId} · platform{' '}
                  {formatUsdCents(row.platformSpendCents ?? 0)}
                  {row.limit != null ? ` / ${formatUsdCents(row.limit)}` : ''} ·
                  BYOK {formatUsdCents(row.orgSpendCents ?? 0)}
                </FieldDescription>
              </Field>
            ))
          )}
          <Button
            type="button"
            disabled={exporting}
            onClick={() => void downloadCsv()}
          >
            Export CSV
          </Button>
        </FieldGroup>
      )}
    </FieldSet>
  );
}
