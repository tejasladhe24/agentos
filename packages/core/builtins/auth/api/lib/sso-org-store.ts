import type { AuthDb } from './rbac-store';

export type OrgSsoProviderType = 'oidc' | 'saml';

export type OrgSsoConnection = {
  providerId: string;
  orgId: string;
  name: string;
  providerType: OrgSsoProviderType;
  issuer: string | null;
  clientId: string | null;
  discoveryEndpoint: string | null;
  samlMetadataUrl: string | null;
  secretKey: string | null;
  defaultRole: string;
  roleMappingJson: string | null;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

export type OrgSsoDomain = {
  id: string;
  orgId: string;
  domain: string;
  providerId: string | null;
  verificationToken: string;
  verifiedAt: string | null;
  createdAt: string;
};

export type OrgSsoPolicy = {
  orgId: string;
  ssoRequired: boolean;
  updatedAt: string;
};

function nowIso(): string {
  return new Date().toISOString();
}

export async function ensureOrgSsoSchema(db: AuthDb): Promise<void> {
  await db.client.query(`
    CREATE TABLE IF NOT EXISTS org_sso_connections (
      provider_id TEXT NOT NULL PRIMARY KEY,
      org_id TEXT NOT NULL,
      name TEXT NOT NULL,
      provider_type TEXT NOT NULL,
      issuer TEXT,
      client_id TEXT,
      discovery_endpoint TEXT,
      saml_metadata_url TEXT,
      secret_key TEXT,
      default_role TEXT NOT NULL,
      role_mapping_json TEXT,
      enabled BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL
    );
  `);
  await db.client.query(`
    CREATE TABLE IF NOT EXISTS org_sso_domains (
      id TEXT NOT NULL PRIMARY KEY,
      org_id TEXT NOT NULL,
      domain TEXT NOT NULL UNIQUE,
      provider_id TEXT,
      verification_token TEXT NOT NULL,
      verified_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL
    );
  `);
  await db.client.query(`
    CREATE TABLE IF NOT EXISTS org_sso_policies (
      org_id TEXT NOT NULL PRIMARY KEY,
      sso_required BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMPTZ NOT NULL
    );
  `);
}

export async function upsertOrgSsoConnection(
  db: AuthDb,
  input: Omit<OrgSsoConnection, 'createdAt' | 'updatedAt'>,
): Promise<OrgSsoConnection> {
  const createdAt = nowIso();
  const updatedAt = createdAt;
  const result = await db.client.query<OrgSsoConnection>(
    `INSERT INTO org_sso_connections (
      provider_id, org_id, name, provider_type, issuer, client_id,
      discovery_endpoint, saml_metadata_url, secret_key, default_role,
      role_mapping_json, enabled, created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6,
      $7, $8, $9, $10,
      $11, $12, $13, $14
    )
    ON CONFLICT (provider_id) DO UPDATE SET
      org_id = EXCLUDED.org_id,
      name = EXCLUDED.name,
      provider_type = EXCLUDED.provider_type,
      issuer = EXCLUDED.issuer,
      client_id = EXCLUDED.client_id,
      discovery_endpoint = EXCLUDED.discovery_endpoint,
      saml_metadata_url = EXCLUDED.saml_metadata_url,
      secret_key = EXCLUDED.secret_key,
      default_role = EXCLUDED.default_role,
      role_mapping_json = EXCLUDED.role_mapping_json,
      enabled = EXCLUDED.enabled,
      updated_at = EXCLUDED.updated_at
    RETURNING
      provider_id AS "providerId",
      org_id AS "orgId",
      name,
      provider_type AS "providerType",
      issuer,
      client_id AS "clientId",
      discovery_endpoint AS "discoveryEndpoint",
      saml_metadata_url AS "samlMetadataUrl",
      secret_key AS "secretKey",
      default_role AS "defaultRole",
      role_mapping_json AS "roleMappingJson",
      enabled,
      created_at::text AS "createdAt",
      updated_at::text AS "updatedAt"`,
    [
      input.providerId,
      input.orgId,
      input.name,
      input.providerType,
      input.issuer,
      input.clientId,
      input.discoveryEndpoint,
      input.samlMetadataUrl,
      input.secretKey,
      input.defaultRole,
      input.roleMappingJson,
      input.enabled,
      createdAt,
      updatedAt,
    ],
  );
  return result.rows[0]!;
}

export async function listOrgSsoConnections(
  db: AuthDb,
  orgId: string,
): Promise<OrgSsoConnection[]> {
  const result = await db.client.query<OrgSsoConnection>(
    `SELECT
      provider_id AS "providerId",
      org_id AS "orgId",
      name,
      provider_type AS "providerType",
      issuer,
      client_id AS "clientId",
      discovery_endpoint AS "discoveryEndpoint",
      saml_metadata_url AS "samlMetadataUrl",
      secret_key AS "secretKey",
      default_role AS "defaultRole",
      role_mapping_json AS "roleMappingJson",
      enabled,
      created_at::text AS "createdAt",
      updated_at::text AS "updatedAt"
    FROM org_sso_connections
    WHERE org_id = $1
    ORDER BY name ASC`,
    [orgId],
  );
  return result.rows;
}

export async function getOrgSsoConnectionByProviderId(
  db: AuthDb,
  providerId: string,
): Promise<OrgSsoConnection | null> {
  const result = await db.client.query<OrgSsoConnection>(
    `SELECT
      provider_id AS "providerId",
      org_id AS "orgId",
      name,
      provider_type AS "providerType",
      issuer,
      client_id AS "clientId",
      discovery_endpoint AS "discoveryEndpoint",
      saml_metadata_url AS "samlMetadataUrl",
      secret_key AS "secretKey",
      default_role AS "defaultRole",
      role_mapping_json AS "roleMappingJson",
      enabled,
      created_at::text AS "createdAt",
      updated_at::text AS "updatedAt"
    FROM org_sso_connections
    WHERE provider_id = $1
    LIMIT 1`,
    [providerId],
  );
  return result.rows[0] ?? null;
}

export async function deleteOrgSsoConnection(
  db: AuthDb,
  orgId: string,
  providerId: string,
): Promise<boolean> {
  const result = await db.client.query(
    `DELETE FROM org_sso_connections WHERE org_id = $1 AND provider_id = $2`,
    [orgId, providerId],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function upsertOrgSsoDomain(
  db: AuthDb,
  input: { orgId: string; domain: string; providerId?: string | null },
): Promise<OrgSsoDomain> {
  const now = nowIso();
  const result = await db.client.query<OrgSsoDomain>(
    `INSERT INTO org_sso_domains (
      id, org_id, domain, provider_id, verification_token, verified_at, created_at
    ) VALUES ($1, $2, $3, $4, $5, NULL, $6)
    ON CONFLICT (domain) DO UPDATE SET
      org_id = EXCLUDED.org_id,
      provider_id = EXCLUDED.provider_id,
      verification_token = EXCLUDED.verification_token,
      verified_at = NULL
    RETURNING
      id,
      org_id AS "orgId",
      domain,
      provider_id AS "providerId",
      verification_token AS "verificationToken",
      verified_at::text AS "verifiedAt",
      created_at::text AS "createdAt"`,
    [
      crypto.randomUUID(),
      input.orgId,
      input.domain.trim().toLowerCase(),
      input.providerId ?? null,
      crypto.randomUUID().replace(/-/g, ''),
      now,
    ],
  );
  return result.rows[0]!;
}

export async function listOrgSsoDomains(
  db: AuthDb,
  orgId: string,
): Promise<OrgSsoDomain[]> {
  const result = await db.client.query<OrgSsoDomain>(
    `SELECT
      id,
      org_id AS "orgId",
      domain,
      provider_id AS "providerId",
      verification_token AS "verificationToken",
      verified_at::text AS "verifiedAt",
      created_at::text AS "createdAt"
    FROM org_sso_domains
    WHERE org_id = $1
    ORDER BY domain ASC`,
    [orgId],
  );
  return result.rows;
}

export async function verifyOrgSsoDomain(
  db: AuthDb,
  orgId: string,
  domain: string,
  token: string,
): Promise<boolean> {
  const result = await db.client.query(
    `UPDATE org_sso_domains
     SET verified_at = $1
     WHERE org_id = $2 AND domain = $3 AND verification_token = $4`,
    [nowIso(), orgId, domain.trim().toLowerCase(), token.trim()],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function deleteOrgSsoDomain(
  db: AuthDb,
  orgId: string,
  domain: string,
): Promise<boolean> {
  const result = await db.client.query(
    `DELETE FROM org_sso_domains WHERE org_id = $1 AND domain = $2`,
    [orgId, domain.trim().toLowerCase()],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function findVerifiedOrgSsoDomain(
  db: AuthDb,
  domain: string,
): Promise<OrgSsoDomain | null> {
  const result = await db.client.query<OrgSsoDomain>(
    `SELECT
      id,
      org_id AS "orgId",
      domain,
      provider_id AS "providerId",
      verification_token AS "verificationToken",
      verified_at::text AS "verifiedAt",
      created_at::text AS "createdAt"
    FROM org_sso_domains
    WHERE domain = $1 AND verified_at IS NOT NULL
    LIMIT 1`,
    [domain.trim().toLowerCase()],
  );
  return result.rows[0] ?? null;
}

export async function getOrgSsoPolicy(
  db: AuthDb,
  orgId: string,
): Promise<OrgSsoPolicy> {
  const result = await db.client.query<OrgSsoPolicy>(
    `SELECT
      org_id AS "orgId",
      sso_required AS "ssoRequired",
      updated_at::text AS "updatedAt"
    FROM org_sso_policies
    WHERE org_id = $1
    LIMIT 1`,
    [orgId],
  );
  return (
    result.rows[0] ?? {
      orgId,
      ssoRequired: false,
      updatedAt: nowIso(),
    }
  );
}

export async function setOrgSsoRequired(
  db: AuthDb,
  orgId: string,
  ssoRequired: boolean,
): Promise<OrgSsoPolicy> {
  const updatedAt = nowIso();
  const result = await db.client.query<OrgSsoPolicy>(
    `INSERT INTO org_sso_policies (org_id, sso_required, updated_at)
     VALUES ($1, $2, $3)
     ON CONFLICT (org_id) DO UPDATE SET
       sso_required = EXCLUDED.sso_required,
       updated_at = EXCLUDED.updated_at
     RETURNING
       org_id AS "orgId",
       sso_required AS "ssoRequired",
       updated_at::text AS "updatedAt"`,
    [orgId, ssoRequired, updatedAt],
  );
  return result.rows[0]!;
}
