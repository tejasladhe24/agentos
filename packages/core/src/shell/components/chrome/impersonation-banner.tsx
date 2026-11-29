import { useEffect, useState } from 'react';
import {
  fetchAuthSession,
  stopImpersonation,
  type AuthSessionOk,
} from '@agentos/core/shell/lib';
import { Button } from '@agentos/ui/components/button';

/**
 * Persistent Shell chrome while an admin is viewing as another user (ticket 160).
 * Fetches session on mount; Stop restores the actor and reloads the page.
 */
export function ImpersonationBanner() {
  const [session, setSession] = useState<AuthSessionOk | null>(null);
  const [stopping, setStopping] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetchAuthSession()
      .then((next) => {
        if (!cancelled) setSession(next);
      })
      .catch(() => {
        if (!cancelled) setSession(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!session?.impersonating) return null;

  const targetName = session.user.name?.trim() || session.user.email || 'user';

  async function onStop() {
    setStopping(true);
    try {
      await stopImpersonation();
      window.location.reload();
    } catch {
      setStopping(false);
    }
  }

  return (
    <div
      className="flex shrink-0 items-center justify-between gap-3 border-b border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-sm text-foreground"
      data-slot="impersonation-banner"
      role="status"
    >
      <p className="min-w-0 truncate">
        Viewing as <span className="font-medium">{targetName}</span>
        {session.actor?.email ? (
          <span className="text-muted-foreground">
            {' '}
            (signed in as {session.actor.email})
          </span>
        ) : null}
      </p>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={stopping}
        onClick={() => void onStop()}
        data-slot="impersonation-stop"
      >
        {stopping ? 'Stopping…' : 'Stop'}
      </Button>
    </div>
  );
}
