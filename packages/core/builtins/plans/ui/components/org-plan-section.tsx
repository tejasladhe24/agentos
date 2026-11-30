import { useEffect, useState } from 'react';
import { useHostJson } from '@agentos/core/client';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@agentos/ui/components/field';
import { LoadingState } from '@agentos/ui/components/loading-state';

type PlanLimits = {
  seats?: number;
  storageBytes?: number;
  aiTokensPerMonth?: number;
  emailPerMonth?: number;
  smsPerMonth?: number;
};

type Plan = {
  id: string;
  name: string;
  extensions: string[];
  limits: PlanLimits;
};

type MeResponse = {
  orgId: string;
  plan: Plan;
  plansDisabled: boolean;
};

function formatLimit(value: number | undefined, unit: string): string {
  if (typeof value !== 'number' || value <= 0) return 'Unlimited';
  return `${value.toLocaleString()} ${unit}`;
}

export function OrgPlanSection() {
  const hostJson = useHostJson();
  const [data, setData] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      const res = await hostJson<MeResponse>(
        '/me',
        undefined,
        'Failed to load plan',
      );
      if (cancelled) return;
      if (!res.ok || !res.data) {
        setError(res.error ?? 'Failed to load plan');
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

  const { plan } = data;
  const limits = plan.limits ?? {};

  return (
    <FieldSet data-setting-entry="org-plan-view">
      <FieldLegend>{plan.name}</FieldLegend>
      <FieldDescription>
        Plan <code>{plan.id}</code> for this organization.
      </FieldDescription>
      <FieldGroup className="mt-4 gap-4">
        <Field>
          <FieldLabel>Included extensions</FieldLabel>
          <FieldDescription>
            {plan.extensions.length === 0
              ? 'All deployment-enabled extensions'
              : plan.extensions.join(', ')}
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel>Seats</FieldLabel>
          <FieldDescription>
            {formatLimit(limits.seats, 'seats')}
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel>Platform storage</FieldLabel>
          <FieldDescription>
            {formatLimit(limits.storageBytes, 'bytes')}
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel>AI tokens / month</FieldLabel>
          <FieldDescription>
            {formatLimit(limits.aiTokensPerMonth, 'tokens')}
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel>Email / month</FieldLabel>
          <FieldDescription>
            {formatLimit(limits.emailPerMonth, 'messages')}
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel>SMS / month</FieldLabel>
          <FieldDescription>
            {formatLimit(limits.smsPerMonth, 'messages')}
          </FieldDescription>
        </Field>
      </FieldGroup>
    </FieldSet>
  );
}
