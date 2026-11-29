import {
  FieldDescription,
  FieldLegend,
  FieldSet,
} from '@agentos/ui/components/field';
import type {
  AccountSsoConnection,
  AccountSsoDomain,
  AccountSsoPolicy,
} from '../lib/account-types';
import { AccountSsoSection } from './account-sso-section';

type Props = {
  canManageSso: boolean;
  busy: boolean;
  connections: AccountSsoConnection[];
  domains: AccountSsoDomain[];
  policy: AccountSsoPolicy | null;
  onCreateConnection: (input: {
    name: string;
    providerId: string;
    providerType: 'oidc' | 'saml';
    domain: string;
    issuer?: string;
    clientId?: string;
    clientSecret?: string;
    samlMetadataUrl?: string;
    defaultRole?: string;
  }) => Promise<void>;
  onDeleteConnection: (providerId: string) => Promise<void>;
  onAddDomain: (input: {
    domain: string;
    providerId?: string;
  }) => Promise<void>;
  onVerifyDomain: (input: { domain: string; token: string }) => Promise<void>;
  onDeleteDomain: (domain: string) => Promise<void>;
  onSetSsoRequired: (required: boolean) => Promise<void>;
};

/** Auth Settings › SSO page (gated by org SSO capability). */
export function AccountSsoSettingsSection(props: Props) {
  if (!props.canManageSso) {
    return (
      <FieldSet data-slot="account-sso">
        <FieldLegend>Single sign-on</FieldLegend>
        <FieldDescription>
          Only organization admins with SSO capability can configure providers
          and domain routing
        </FieldDescription>
      </FieldSet>
    );
  }

  return (
    <AccountSsoSection
      busy={props.busy}
      connections={props.connections}
      domains={props.domains}
      policy={props.policy}
      onCreateConnection={props.onCreateConnection}
      onDeleteConnection={props.onDeleteConnection}
      onAddDomain={props.onAddDomain}
      onVerifyDomain={props.onVerifyDomain}
      onDeleteDomain={props.onDeleteDomain}
      onSetSsoRequired={props.onSetSsoRequired}
    />
  );
}
