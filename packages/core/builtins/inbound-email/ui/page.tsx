import { useCan } from '@agentos/core/client';

import { EmailPanel } from './components/email-panel';
import { useEmailSection } from './lib/use-email-section';

/**
 * Email secondary Activity Bar page — inbox, compose, deliveries, addresses.
 * Compose / address provisioning gated by `email.send` via fail-closed `<Can>` hook.
 */
export default function EmailManagerPage() {
  const [section] = useEmailSection();
  const canSend = useCan(['email.send'], 'all');

  return <EmailPanel section={section} canSend={canSend === true} />;
}
