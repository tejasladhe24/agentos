import { useEffect, useState } from 'react';

import {
  fetchInvitePreview,
  readInviteParam,
  type InvitePreview,
} from '@agentos/core/shell/lib';

export type UseInvitePreviewResult = {
  /** `?invite=<id>` from the URL, or null. */
  inviteId: string | null;
  /** The invite's org and address once loaded; null for none or an unknown id. */
  invite: InvitePreview | null;
};

/**
 * Load what an org invitation link is for (`/register?invite=<id>`). A failed
 * or unknown lookup leaves `invite` null, so the page behaves as a normal
 * sign-up and the default-org rules apply.
 */
export function useInvitePreview(search: string): UseInvitePreviewResult {
  const inviteId = readInviteParam(search);
  const [loaded, setLoaded] = useState<{
    id: string;
    invite: InvitePreview;
  } | null>(null);

  useEffect(() => {
    if (!inviteId) return;
    let cancelled = false;
    fetchInvitePreview(inviteId)
      .then((invite) => {
        if (!cancelled && invite) setLoaded({ id: inviteId, invite });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [inviteId]);

  return {
    inviteId,
    invite: loaded && loaded.id === inviteId ? loaded.invite : null,
  };
}
