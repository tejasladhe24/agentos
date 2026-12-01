import { useCallback, useEffect, useState } from 'react';
import { useHostJson, useHostNotifications } from '@agentos/core/client';
import { Button } from '@agentos/ui/components/button';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@agentos/ui/components/field';
import { Input } from '@agentos/ui/components/input';
import { LoadingState } from '@agentos/ui/components/loading-state';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@agentos/ui/components/select';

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
  archived?: boolean;
};

type OrgPlanAssignment = {
  orgId: string;
  planId: string;
  enabledExtensions?: string[];
  disabledExtensions?: string[];
};

type PlansListResponse = {
  plans: Plan[];
  defaultPlanId: string;
  plansDisabled: boolean;
};

type OrgPlansResponse = {
  assignments: OrgPlanAssignment[];
};

function parseOptionalNumber(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Operator enters USD; store integer cents. */
function parseOptionalUsdToCents(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return Math.round(n * 100);
}

function formatUsdCents(cents: number | undefined): string {
  if (typeof cents !== 'number' || cents <= 0) return '∞';
  return `$${(cents / 100).toFixed(2)}`;
}

export function OperatorPlansSection() {
  const hostJson = useHostJson();
  const notifications = useHostNotifications();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [assignments, setAssignments] = useState<OrgPlanAssignment[]>([]);
  const [plansDisabled, setPlansDisabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSeats, setNewSeats] = useState('');
  const [newStorage, setNewStorage] = useState('');
  const [newAi, setNewAi] = useState('');
  const [assignOrgId, setAssignOrgId] = useState('');
  const [assignPlanId, setAssignPlanId] = useState('');

  const reload = useCallback(async () => {
    setLoading(true);
    const [plansRes, orgsRes] = await Promise.all([
      hostJson<PlansListResponse>('/plans', undefined, 'Failed to list plans'),
      hostJson<OrgPlansResponse>(
        '/org-plans',
        undefined,
        'Failed to list org plans',
      ),
    ]);
    if (plansRes.ok && plansRes.data) {
      setPlans(plansRes.data.plans);
      setPlansDisabled(plansRes.data.plansDisabled);
      if (!assignPlanId && plansRes.data.plans[0]) {
        setAssignPlanId(plansRes.data.plans[0].id);
      }
    }
    if (orgsRes.ok && orgsRes.data) {
      setAssignments(orgsRes.data.assignments);
    }
    setLoading(false);
  }, [hostJson, assignPlanId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function createPlan() {
    const name = newName.trim();
    if (!name) return;
    setBusy(true);
    const res = await hostJson<Plan>(
      '/plans',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name,
          limits: {
            seats: parseOptionalNumber(newSeats),
            storageBytes: parseOptionalNumber(newStorage),
            aiSpendCentsPerMonth: parseOptionalUsdToCents(newAi),
          },
        }),
      },
      'Failed to create plan',
    );
    setBusy(false);
    if (!res.ok) {
      void notifications.show(res.error ?? 'Create failed', 'error');
      return;
    }
    void notifications.show(
      `Created plan ${res.data?.name ?? name}`,
      'success',
    );
    setNewName('');
    setNewSeats('');
    setNewStorage('');
    setNewAi('');
    await reload();
  }

  async function assignPlan() {
    const orgId = assignOrgId.trim();
    if (!orgId || !assignPlanId) return;
    setBusy(true);
    const res = await hostJson(
      `/orgs/${encodeURIComponent(orgId)}/plan`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ planId: assignPlanId }),
      },
      'Failed to assign plan',
    );
    setBusy(false);
    if (!res.ok) {
      void notifications.show(res.error ?? 'Assign failed', 'error');
      return;
    }
    void notifications.show(`Assigned ${assignPlanId} to ${orgId}`, 'success');
    setAssignOrgId('');
    await reload();
  }

  if (loading && plans.length === 0) {
    return <LoadingState>Loading plans…</LoadingState>;
  }

  if (plansDisabled) {
    return (
      <FieldSet data-setting-entry="plan-editor">
        <FieldLegend>Plans</FieldLegend>
        <FieldDescription>
          Per-org plans are disabled when tenancy is single-organization.
        </FieldDescription>
      </FieldSet>
    );
  }

  return (
    <>
      <FieldSet data-setting-entry="plan-editor">
        <FieldLegend>Plans</FieldLegend>
        <FieldDescription>
          Named plans control extension availability and seat / storage / usage
          ceilings for each organization.
        </FieldDescription>
        <FieldGroup className="mt-4 gap-3">
          {plans.map((plan) => (
            <Field key={plan.id}>
              <FieldLabel>
                {plan.name}{' '}
                <span className="text-muted-foreground font-normal">
                  ({plan.id})
                </span>
              </FieldLabel>
              <FieldDescription>
                Extensions:{' '}
                {plan.extensions.length === 0
                  ? 'all'
                  : plan.extensions.join(', ')}
                {' · '}
                Seats: {plan.limits.seats ?? '∞'}
                {' · '}
                Storage: {plan.limits.storageBytes ?? '∞'}
                {' · '}
                AI spend/mo: {formatUsdCents(plan.limits.aiSpendCentsPerMonth)}
              </FieldDescription>
            </Field>
          ))}
        </FieldGroup>
      </FieldSet>

      <FieldSet>
        <FieldLegend>Create plan</FieldLegend>
        <FieldGroup className="gap-3">
          <Field>
            <FieldLabel htmlFor="plan-name">Name</FieldLabel>
            <Input
              id="plan-name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Growth"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="plan-seats">Seats (optional)</FieldLabel>
            <Input
              id="plan-seats"
              inputMode="numeric"
              value={newSeats}
              onChange={(e) => setNewSeats(e.target.value)}
              placeholder="Unlimited"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="plan-storage">
              Storage bytes (optional)
            </FieldLabel>
            <Input
              id="plan-storage"
              inputMode="numeric"
              value={newStorage}
              onChange={(e) => setNewStorage(e.target.value)}
              placeholder="Unlimited"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="plan-ai">
              AI spend / month USD (optional)
            </FieldLabel>
            <Input
              id="plan-ai"
              inputMode="decimal"
              value={newAi}
              onChange={(e) => setNewAi(e.target.value)}
              placeholder="e.g. 20"
            />
            <FieldDescription>
              Monthly platform AI credit at model API rates (stored as cents).
            </FieldDescription>
          </Field>
          <Button
            type="button"
            disabled={busy || !newName.trim()}
            onClick={() => void createPlan()}
          >
            Create plan
          </Button>
        </FieldGroup>
      </FieldSet>

      <FieldSet>
        <FieldLegend>Assign org → plan</FieldLegend>
        <FieldGroup className="gap-3">
          <Field>
            <FieldLabel htmlFor="assign-org">Organization id</FieldLabel>
            <Input
              id="assign-org"
              value={assignOrgId}
              onChange={(e) => setAssignOrgId(e.target.value)}
              placeholder="org_…"
            />
          </Field>
          <Field>
            <FieldLabel>Plan</FieldLabel>
            <Select
              value={assignPlanId}
              onValueChange={(value) => {
                if (value) setAssignPlanId(value);
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select plan" />
              </SelectTrigger>
              <SelectContent>
                {plans.map((plan) => (
                  <SelectItem key={plan.id} value={plan.id}>
                    {plan.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Button
            type="button"
            disabled={busy || !assignOrgId.trim() || !assignPlanId}
            onClick={() => void assignPlan()}
          >
            Assign
          </Button>
        </FieldGroup>
      </FieldSet>

      {assignments.length > 0 ? (
        <FieldSet>
          <FieldLegend>Current assignments</FieldLegend>
          <FieldGroup className="gap-2">
            {assignments.map((a) => (
              <Field key={a.orgId}>
                <FieldDescription>
                  <code>{a.orgId}</code> → <code>{a.planId}</code>
                </FieldDescription>
              </Field>
            ))}
          </FieldGroup>
        </FieldSet>
      ) : null}
    </>
  );
}
