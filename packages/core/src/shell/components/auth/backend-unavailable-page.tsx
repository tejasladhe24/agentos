import { Button } from '@agentos/ui/components/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@agentos/ui/components/empty';
import { CloudSlashIcon } from '@phosphor-icons/react';
import { AuthPublicLayout } from './auth-public-layout';

export type BackendUnavailablePageBranding = {
  appName: string;
  logoUrl?: string;
};

export type BackendUnavailablePageProps = {
  branding?: BackendUnavailablePageBranding;
  /** Called when the user chooses Retry (defaults to full page reload). */
  onRetry?: () => void;
};

/**
 * Shown when gateway/auth health never becomes ready during boot (e.g. Cloudflare
 * cold start exhausted the client poll budget).
 */
export function BackendUnavailablePage({
  branding = { appName: 'AgentOS' },
  onRetry,
}: BackendUnavailablePageProps) {
  function handleRetry() {
    if (onRetry) {
      onRetry();
      return;
    }
    window.location.reload();
  }

  return (
    <AuthPublicLayout>
      <Empty className="border border-dashed" data-agentos-backend-unavailable>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CloudSlashIcon weight="duotone" />
          </EmptyMedia>
          <EmptyTitle>Backend unavailable</EmptyTitle>
          <EmptyDescription>
            {branding.appName} could not reach its API after several health
            checks. The server may still be waking up — try again in a moment.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button type="button" onClick={handleRetry}>
            Retry
          </Button>
        </EmptyContent>
      </Empty>
    </AuthPublicLayout>
  );
}
