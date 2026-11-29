import { parseErrorBody } from '@agentos/core/client/lib/host-json';
import { useCallback, useState } from 'react';
import type {
  AccountSsoConnection,
  AccountSsoDomain,
  AccountSsoPolicy,
} from './account-types';

type ApiLike = {
  fetch: (
    path: string,
    init?: { method?: string; headers?: Record<string, string>; body?: string },
  ) => Promise<{ ok: boolean; body: string }>;
};

type NotificationsLike = {
  show: (message: string, level: 'info' | 'warning' | 'error') => Promise<void>;
};

function parseSsoPayload(body: string): {
  connections: AccountSsoConnection[];
  domains: AccountSsoDomain[];
  policy: AccountSsoPolicy | null;
} {
  const data = JSON.parse(body) as {
    connections?: AccountSsoConnection[];
    domains?: AccountSsoDomain[];
    policy?: AccountSsoPolicy | null;
  };
  return {
    connections: data.connections ?? [],
    domains: data.domains ?? [],
    policy: data.policy ?? null,
  };
}

export function useAccountSso(api: ApiLike, notifications: NotificationsLike) {
  const [ssoConnections, setSsoConnections] = useState<AccountSsoConnection[]>(
    [],
  );
  const [ssoDomains, setSsoDomains] = useState<AccountSsoDomain[]>([]);
  const [ssoPolicy, setSsoPolicy] = useState<AccountSsoPolicy | null>(null);

  const clear = useCallback(() => {
    setSsoConnections([]);
    setSsoDomains([]);
    setSsoPolicy(null);
  }, []);

  const refreshSsoDetails = useCallback(async () => {
    const ssoRes = await api.fetch('/orgs/sso');
    if (!ssoRes.ok) return;
    try {
      const parsed = parseSsoPayload(ssoRes.body);
      setSsoConnections(parsed.connections);
      setSsoDomains(parsed.domains);
      setSsoPolicy(parsed.policy);
    } catch {
      clear();
    }
  }, [api, clear]);

  const onCreateSsoConnection = useCallback(
    async (input: {
      name: string;
      providerId: string;
      providerType: 'oidc' | 'saml';
      domain: string;
      issuer?: string;
      clientId?: string;
      clientSecret?: string;
      samlMetadataUrl?: string;
      defaultRole?: string;
    }) => {
      const res = await api.fetch('/orgs/sso/connections', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        throw new Error(
          parseErrorBody(res.body, 'Failed to create SSO connection'),
        );
      }
      await refreshSsoDetails();
      await notifications.show('SSO connection added', 'info');
    },
    [api, notifications, refreshSsoDetails],
  );

  const onDeleteSsoConnection = useCallback(
    async (providerId: string) => {
      const res = await api.fetch(
        `/orgs/sso/connections/${encodeURIComponent(providerId)}`,
        { method: 'DELETE' },
      );
      if (!res.ok) {
        throw new Error(
          parseErrorBody(res.body, 'Failed to delete SSO connection'),
        );
      }
      await refreshSsoDetails();
      await notifications.show('SSO connection deleted', 'info');
    },
    [api, notifications, refreshSsoDetails],
  );

  const onAddSsoDomain = useCallback(
    async (input: { domain: string; providerId?: string }) => {
      const res = await api.fetch('/orgs/sso/domains', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        throw new Error(parseErrorBody(res.body, 'Failed to add SSO domain'));
      }
      await refreshSsoDetails();
      await notifications.show('SSO domain added', 'info');
    },
    [api, notifications, refreshSsoDetails],
  );

  const onVerifySsoDomain = useCallback(
    async (input: { domain: string; token: string }) => {
      const res = await api.fetch('/orgs/sso/domains/verify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        throw new Error(
          parseErrorBody(res.body, 'Failed to verify SSO domain'),
        );
      }
      await refreshSsoDetails();
      await notifications.show('SSO domain verified', 'info');
    },
    [api, notifications, refreshSsoDetails],
  );

  const onDeleteSsoDomain = useCallback(
    async (domain: string) => {
      const res = await api.fetch(
        `/orgs/sso/domains/${encodeURIComponent(domain)}`,
        {
          method: 'DELETE',
        },
      );
      if (!res.ok) {
        throw new Error(
          parseErrorBody(res.body, 'Failed to delete SSO domain'),
        );
      }
      await refreshSsoDetails();
      await notifications.show('SSO domain deleted', 'info');
    },
    [api, notifications, refreshSsoDetails],
  );

  const onSetSsoRequired = useCallback(
    async (ssoRequired: boolean) => {
      const res = await api.fetch('/orgs/sso/policy', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ssoRequired }),
      });
      if (!res.ok) {
        throw new Error(
          parseErrorBody(res.body, 'Failed to update SSO policy'),
        );
      }
      try {
        const data = JSON.parse(res.body) as {
          policy?: AccountSsoPolicy | null;
        };
        if (data.policy) setSsoPolicy(data.policy);
      } catch {
        // Fall through to a full SSO refresh below.
      }
      await refreshSsoDetails();
      await notifications.show('SSO policy updated', 'info');
    },
    [api, notifications, refreshSsoDetails],
  );

  return {
    ssoConnections,
    ssoDomains,
    ssoPolicy,
    clearSsoState: clear,
    refreshSsoDetails,
    onCreateSsoConnection,
    onDeleteSsoConnection,
    onAddSsoDomain,
    onVerifySsoDomain,
    onDeleteSsoDomain,
    onSetSsoRequired,
  };
}
