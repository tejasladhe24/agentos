import { useState } from 'react';
import { DotsThreeIcon } from '@phosphor-icons/react';
import { Badge } from '@agentos/ui/components/badge';
import { Button } from '@agentos/ui/components/button';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
} from '@agentos/ui/components/field';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@agentos/ui/components/dropdown-menu';
import { Input } from '@agentos/ui/components/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@agentos/ui/components/select';
import type {
  AccountSsoConnection,
  AccountSsoDomain,
  AccountSsoPolicy,
} from '../lib/account-types';
import { formatAccountLabel } from '../lib/format-account-label';

type Props = {
  busy?: boolean;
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

export function AccountSsoSection(props: Props) {
  const [error, setError] = useState<string | null>(null);
  const [providerType, setProviderType] = useState<'oidc' | 'saml'>('oidc');
  const [name, setName] = useState('');
  const [providerId, setProviderId] = useState('');
  const [domain, setDomain] = useState('');
  const [issuer, setIssuer] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [samlMetadataUrl, setSamlMetadataUrl] = useState('');
  const [defaultRole, setDefaultRole] = useState('org_member');
  const [newDomain, setNewDomain] = useState('');
  const [newDomainProviderId, setNewDomainProviderId] = useState('');
  const [verifyDomain, setVerifyDomain] = useState('');
  const [verifyToken, setVerifyToken] = useState('');

  const providerTypeItems = [
    { value: 'oidc', label: formatAccountLabel('oidc') },
    { value: 'saml', label: formatAccountLabel('saml') },
  ] as const;
  const defaultRoleItems = [
    { value: 'org_member', label: formatAccountLabel('org_member') },
    { value: 'org_admin', label: formatAccountLabel('org_admin') },
  ] as const;
  const policyItems = [
    { value: 'required', label: 'SSO required' },
    { value: 'allowed', label: 'Password allowed' },
  ] as const;

  async function run(action: () => Promise<void>) {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'SSO action failed');
    }
  }

  return (
    <FieldSet data-slot="account-sso">
      <FieldLegend>Single sign-on</FieldLegend>
      <FieldDescription>
        Configure provider connections, domain routing, and sign-in enforcement
        for this organization
      </FieldDescription>
      {error ? <FieldError>{error}</FieldError> : null}

      <FieldGroup className="gap-6">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-sm font-medium text-foreground">
              Password sign-in policy
            </p>
            <p className="text-xs text-muted-foreground">
              Require SSO for users on verified organization domains
            </p>
          </div>
          <Select
            items={[...policyItems]}
            value={props.policy?.ssoRequired ? 'required' : 'allowed'}
            onValueChange={(value) =>
              void run(() => props.onSetSsoRequired(value === 'required'))
            }
          >
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {policyItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <FieldSeparator />

        <div className="space-y-3">
          <div className="space-y-1">
            <p className="text-sm font-medium text-foreground">
              Add connection
            </p>
            <p className="text-xs text-muted-foreground">
              Create an OIDC or SAML provider and map it to a domain
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Field>
              <FieldLabel>Name</FieldLabel>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>Provider ID</FieldLabel>
              <Input
                value={providerId}
                onChange={(e) => setProviderId(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel>Domain</FieldLabel>
              <Input
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder="acme.com"
              />
            </Field>
            <Field>
              <FieldLabel>Provider type</FieldLabel>
              <Select
                items={[...providerTypeItems]}
                value={providerType}
                onValueChange={(v) => setProviderType(v as 'oidc' | 'saml')}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {providerTypeItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {providerType === 'oidc' ? (
              <>
                <Field>
                  <FieldLabel>Issuer</FieldLabel>
                  <Input
                    value={issuer}
                    onChange={(e) => setIssuer(e.target.value)}
                    placeholder="https://idp.example.com"
                  />
                </Field>
                <Field>
                  <FieldLabel>Client ID</FieldLabel>
                  <Input
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel>Client secret</FieldLabel>
                  <Input
                    type="password"
                    value={clientSecret}
                    onChange={(e) => setClientSecret(e.target.value)}
                  />
                </Field>
              </>
            ) : (
              <Field className="md:col-span-2">
                <FieldLabel>SAML metadata URL</FieldLabel>
                <Input
                  value={samlMetadataUrl}
                  onChange={(e) => setSamlMetadataUrl(e.target.value)}
                />
              </Field>
            )}
            <Field>
              <FieldLabel>Default role</FieldLabel>
              <Select
                items={[...defaultRoleItems]}
                value={defaultRole}
                onValueChange={(value) => setDefaultRole(value ?? 'org_member')}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Org Member" />
                </SelectTrigger>
                <SelectContent>
                  {defaultRoleItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={props.busy}
            onClick={() =>
              void run(async () => {
                await props.onCreateConnection({
                  name,
                  providerId,
                  providerType,
                  domain,
                  issuer,
                  clientId,
                  clientSecret,
                  samlMetadataUrl,
                  defaultRole,
                });
                setName('');
                setProviderId('');
                setDomain('');
                setIssuer('');
                setClientId('');
                setClientSecret('');
                setSamlMetadataUrl('');
              })
            }
          >
            Save connection
          </Button>
        </div>

        <FieldSeparator />

        <div className="space-y-3">
          <p className="text-sm font-medium text-foreground">
            Existing connections
          </p>
          {props.connections.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No SSO connections yet
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {props.connections.map((connection) => (
                <li
                  key={connection.providerId}
                  className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-foreground">
                      {connection.name}
                    </p>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Badge variant="outline">
                        {formatAccountLabel(connection.providerType)}
                      </Badge>
                      <span>{connection.providerId}</span>
                      {connection.hasSecret ? (
                        <Badge variant="outline">Secret saved</Badge>
                      ) : null}
                    </div>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={props.busy}
                          aria-label={`Connection actions for ${connection.name}`}
                        />
                      }
                    >
                      <DotsThreeIcon className="size-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() =>
                          void run(() =>
                            props.onDeleteConnection(connection.providerId),
                          )
                        }
                      >
                        Delete connection
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              ))}
            </ul>
          )}
        </div>

        <FieldSeparator />

        <div className="space-y-3">
          <div className="space-y-1">
            <p className="text-sm font-medium text-foreground">
              Domain routing
            </p>
            <p className="text-xs text-muted-foreground">
              Map email domains to an SSO provider for discovery
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Field>
              <FieldLabel>Domain</FieldLabel>
              <Input
                value={newDomain}
                onChange={(e) => setNewDomain(e.target.value)}
                placeholder="acme.com"
              />
            </Field>
            <Field>
              <FieldLabel>Provider ID (optional)</FieldLabel>
              <Input
                value={newDomainProviderId}
                onChange={(e) => setNewDomainProviderId(e.target.value)}
              />
            </Field>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={props.busy}
            onClick={() =>
              void run(async () => {
                await props.onAddDomain({
                  domain: newDomain,
                  ...(newDomainProviderId
                    ? { providerId: newDomainProviderId }
                    : {}),
                });
                setNewDomain('');
                setNewDomainProviderId('');
              })
            }
          >
            Add domain
          </Button>
          {props.domains.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No mapped domains yet
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {props.domains.map((item) => (
                <li
                  key={item.id}
                  className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-foreground">
                      {item.domain}
                    </p>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Badge variant={item.verifiedAt ? 'default' : 'outline'}>
                        {item.verifiedAt
                          ? formatAccountLabel('verified')
                          : formatAccountLabel('pending')}
                      </Badge>
                      <span>TXT: {item.verificationToken}</span>
                    </div>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={props.busy}
                          aria-label={`Domain actions for ${item.domain}`}
                        />
                      }
                    >
                      <DotsThreeIcon className="size-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() =>
                          void run(() => props.onDeleteDomain(item.domain))
                        }
                      >
                        Delete domain
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              ))}
            </ul>
          )}
        </div>

        <FieldSeparator />

        <div className="space-y-3">
          <div className="space-y-1">
            <p className="text-sm font-medium text-foreground">Verify domain</p>
            <p className="text-xs text-muted-foreground">
              Confirm ownership with the DNS TXT token from domain routing
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Field>
              <FieldLabel>Domain</FieldLabel>
              <Input
                value={verifyDomain}
                onChange={(e) => setVerifyDomain(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel>TXT token</FieldLabel>
              <Input
                value={verifyToken}
                onChange={(e) => setVerifyToken(e.target.value)}
              />
            </Field>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={props.busy}
            onClick={() =>
              void run(async () => {
                await props.onVerifyDomain({
                  domain: verifyDomain,
                  token: verifyToken,
                });
                setVerifyDomain('');
                setVerifyToken('');
              })
            }
          >
            Verify domain
          </Button>
        </div>
      </FieldGroup>
    </FieldSet>
  );
}
