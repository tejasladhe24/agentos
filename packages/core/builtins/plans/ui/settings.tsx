import { SettingsPage } from '@agentos/core/client/components/settings-page';
import { useSettingsTarget } from '@agentos/core/client';
import { FieldGroup } from '@agentos/ui/components/field';

import { OperatorPlansSection } from './components/operator-plans-section';
import { OrgPlanSection } from './components/org-plan-section';

/**
 * Plans settings — operator CRUD (`plans`) and org-admin read-only (`org-plan`).
 * Hidden from nav when `tenancy.orgs === 'single'`.
 */
export default function PlansSettings() {
  const target = useSettingsTarget();
  const section = target.section || 'plans';

  return (
    <SettingsPage data-slot="plans-settings">
      <FieldGroup className="gap-8">
        {section === 'org-plan' ? <OrgPlanSection /> : <OperatorPlansSection />}
      </FieldGroup>
    </SettingsPage>
  );
}
