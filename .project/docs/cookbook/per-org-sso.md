# Cookbook — Per-org SSO (Okta, Entra, Google Workspace)

Each customer org can register its own OIDC or SAML identity provider (ticket **123**). Deployment-wide env SSO (`AGENT_OS_EXT_AUTH_SSO_*`) remains the **default** IdP for demos / single-tenant internal deploys. Per-org connections override routing when the user’s email domain is **verified** for that org.

## Who can configure

- `system_admin` (operators)
- `org_admin` when `tenancy.orgAdminCan` includes `'sso'`

UI: **Settings → Organization → SSO**.

## Callback / ACS URLs

Point the IdP at the auth builtin (gateway):

| Protocol                 | URL                                                                 |
| ------------------------ | ------------------------------------------------------------------- |
| OIDC redirect / callback | `{AGENT_OS_EXT_AUTH_BASE_URL}/sso/callback/{providerId}`            |
| SAML ACS                 | under `{AGENT_OS_EXT_AUTH_BASE_URL}/sso/…` (Better Auth SSO plugin) |

`AGENT_OS_EXT_AUTH_BASE_URL` is the public auth origin as seen by browsers (same as Better Auth `baseURL`).

## Domain verification

1. Add the email domain (e.g. `acme.com`) on the org’s SSO connection.
2. Create a DNS **TXT** record with the token shown in Settings.
3. Click verify in Settings (`POST /api/ext/auth/orgs/sso/domains/verify`).
4. Sign-in with `user@acme.com` routes to that org’s provider (`POST /sign-in/sso` with `{ email }` or `{ domain }`).

Soft-claimed org domains from tenancy join (**121**) are separate from **SSO domain verification** (TXT). SSO routing requires the verified SSO domain row.

## OIDC — Okta

1. Okta Admin → Applications → Create App Integration → OIDC → Web.
2. Sign-in redirect URI: `{AUTH_BASE}/sso/callback/{providerId}` (choose a stable `providerId`, e.g. `acme-okta`).
3. Copy Issuer (e.g. `https://dev-xxx.okta.com/oauth2/default`), Client ID, Client Secret.
4. In AgentOS Settings → SSO: type **OIDC**, paste issuer / discovery URL, client id; store the secret (vault). Default role: `org_member`.
5. Add + verify `acme.com`. Optional: enable **SSO required** so password sign-in is blocked for that domain (`system_admin` exempt).

## OIDC — Microsoft Entra ID

1. Entra admin center → App registrations → New registration.
2. Redirect URI (Web): `{AUTH_BASE}/sso/callback/{providerId}`.
3. Certificates & secrets → new client secret.
4. Endpoints → OpenID Connect metadata document (discovery URL), or issuer `https://login.microsoftonline.com/{tenantId}/v2.0`.
5. Register in AgentOS as OIDC with client id + secret; verify the company domain.

## OIDC — Google Workspace

1. Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client ID (Web).
2. Authorized redirect URI: `{AUTH_BASE}/sso/callback/{providerId}`.
3. Issuer / discovery: `https://accounts.google.com` (use Google’s OpenID configuration).
4. Restrict the OAuth consent screen to your Workspace domain; verify that domain in AgentOS SSO settings.

## SAML

1. In the IdP, create a SAML app; set ACS / Entity ID to the Better Auth SAML endpoints under `{AUTH_BASE}/sso/…`.
2. Copy the IdP **metadata URL**.
3. In AgentOS: type **SAML**, paste metadata URL, set `providerId` + name, default role `org_member`.
4. Verify the email domain as above.

## Role and permission-group mapping

- **Default role** on the connection must be a fixed membership role: `org_admin` or `org_member` (ticket **155**). Do not map IdP groups to portfolio roles like `reviewer` / `sales`.
- Optional `roleMappingJson` on the connection:

```json
{ "permissionGroupIds": ["pg_…"] }
```

On first SSO provision into the org, auth assigns those **permission groups** when they belong to the org (ticket **157**).

## SSO required

When **SSO required** is on for an org, email/password sign-in for users on that org’s verified domains returns `403` (`SSO_REQUIRED`). Operators (`system_admin`) remain able to use password where applicable.

## API sketch

| Method       | Path                                             | Role                                                       |
| ------------ | ------------------------------------------------ | ---------------------------------------------------------- |
| `GET`/`POST` | `/api/ext/auth/orgs/sso/connections`             | List / create org connections                              |
| `DELETE`     | `/api/ext/auth/orgs/sso/connections/:providerId` | Remove                                                     |
| `POST`       | `/api/ext/auth/orgs/sso/domains`                 | Add domain (+ TXT token)                                   |
| `POST`       | `/api/ext/auth/orgs/sso/domains/verify`          | Confirm TXT                                                |
| `PUT`        | `/api/ext/auth/orgs/sso/policy`                  | `{ ssoRequired }`                                          |
| `POST`       | `/api/ext/auth/sign-in/sso`                      | `{ callbackURL, email \| domain \| providerId }` → IdP URL |

See also [builtins.md](../builtins.md) (Auth production env + tenancy).
