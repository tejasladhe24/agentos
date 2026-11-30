import {
  assignDefaultPlanToOrg,
  createDbPlansStore,
} from '@agentos/core/plans';

import { ORG_ROLE_ORG_ADMIN } from './org-roles';
import type { AuthDb } from './rbac-store';

export type OrgMembership = {
  id: string;
  name: string;
  role: string;
};

export type Organization = {
  id: string;
  name: string;
  createdAt: string;
};

/** Invite lifetime (ticket 121). */
export const ORG_INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Demo org shared by seeded local users. */
export const DEMO_ORG_NAME = 'Demo Organization';

/** Ensure org / membership / active-org tables exist on the auth connection. */
export async function ensureOrgSchema(db: AuthDb): Promise<void> {
  await db.client.query(`
    CREATE TABLE IF NOT EXISTS organizations (
      id TEXT NOT NULL PRIMARY KEY,
      name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL
    );
  `);
  await db.client.query(`
    CREATE TABLE IF NOT EXISTS org_members (
      org_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      PRIMARY KEY (org_id, user_id)
    );
  `);
  await db.client.query(`
    CREATE TABLE IF NOT EXISTS user_active_org (
      user_id TEXT NOT NULL PRIMARY KEY,
      org_id TEXT NOT NULL
    );
  `);
  await db.client.query(`
    CREATE TABLE IF NOT EXISTS org_invites (
      id TEXT NOT NULL PRIMARY KEY,
      org_id TEXT NOT NULL,
      email TEXT NOT NULL,
      role TEXT NOT NULL,
      invited_by TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL,
      expires_at TIMESTAMPTZ,
      UNIQUE (org_id, email)
    );
  `);
  await db.client.query(`
    ALTER TABLE org_invites ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
  `);
  await db.client.query(`
    CREATE TABLE IF NOT EXISTS org_domains (
      domain TEXT NOT NULL PRIMARY KEY,
      org_id TEXT NOT NULL,
      claimed_at TIMESTAMPTZ NOT NULL
    );
  `);
}

function newOrgId(): string {
  return crypto.randomUUID();
}

function nowIso(): string {
  return new Date().toISOString();
}

export async function createOrganization(
  db: AuthDb,
  input: { name: string; creatorUserId: string; role?: string },
): Promise<Organization> {
  const id = newOrgId();
  const name = input.name.trim();
  const createdAt = nowIso();
  const role = input.role ?? ORG_ROLE_ORG_ADMIN;

  if (!name) {
    throw new Error('organization name required');
  }

  await db.client.query(
    `INSERT INTO organizations (id, name, created_at) VALUES ($1, $2, $3)`,
    [id, name, createdAt],
  );
  await db.client.query(
    `INSERT INTO org_members (org_id, user_id, role) VALUES ($1, $2, $3)`,
    [id, input.creatorUserId, role],
  );

  await setActiveOrg(db, input.creatorUserId, id);

  // Ticket 124: assign default plan (best-effort; never fails org create).
  try {
    await assignDefaultPlanToOrg(createDbPlansStore(), id);
  } catch {
    // plans / db-store may be down during isolated auth tests
  }

  return { id, name, createdAt };
}

export async function updateOrganization(
  db: AuthDb,
  orgId: string,
  name: string,
): Promise<Organization | null> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('organization name required');
  }

  const result = await db.client.query<Organization>(
    `UPDATE organizations SET name = $1 WHERE id = $2
     RETURNING id, name, created_at::text AS "createdAt"`,
    [trimmed, orgId],
  );
  return result.rows[0] ?? null;
}

export async function deleteOrganization(
  db: AuthDb,
  orgId: string,
): Promise<boolean> {
  const result = await db.client.query(
    `DELETE FROM organizations WHERE id = $1`,
    [orgId],
  );
  if ((result.rowCount ?? 0) === 0) return false;
  await db.client.query(`DELETE FROM org_members WHERE org_id = $1`, [orgId]);
  await db.client.query(`DELETE FROM user_active_org WHERE org_id = $1`, [
    orgId,
  ]);
  await db.client.query(`DELETE FROM org_invites WHERE org_id = $1`, [orgId]);
  await db.client.query(`DELETE FROM org_domains WHERE org_id = $1`, [orgId]);
  return true;
}

export async function findUserByEmail(
  db: AuthDb,
  email: string,
): Promise<{ id: string; email: string; name: string } | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;

  const result = await db.client.query<{
    id: string;
    email: string;
    name: string;
  }>(`SELECT id, email, name FROM "user" WHERE LOWER(email) = $1 LIMIT 1`, [
    normalized,
  ]);
  return result.rows[0] ?? null;
}

export async function addOrgMember(
  db: AuthDb,
  orgId: string,
  userId: string,
  role: string,
): Promise<boolean> {
  const trimmed = role.trim();
  if (!trimmed) throw new Error('role required');

  const result = await db.client.query(
    `INSERT INTO org_members (org_id, user_id, role) VALUES ($1, $2, $3)
     ON CONFLICT DO NOTHING`,
    [orgId, userId, trimmed],
  );
  if ((result.rowCount ?? 0) > 0) {
    const active = await getActiveOrgId(db, userId);
    if (!active) await setActiveOrg(db, userId, orgId);
  }
  return (result.rowCount ?? 0) > 0;
}

export async function createOrgInvite(
  db: AuthDb,
  input: { orgId: string; email: string; role: string; invitedBy: string },
): Promise<OrgInvite> {
  const email = input.email.trim().toLowerCase();
  const role = input.role.trim();
  if (!email) throw new Error('email required');
  if (!role) throw new Error('role required');
  const id = crypto.randomUUID();
  const createdAt = nowIso();
  const expiresAt = new Date(Date.now() + ORG_INVITE_TTL_MS).toISOString();

  const result = await db.client.query<OrgInvite>(
    `INSERT INTO org_invites (id, org_id, email, role, invited_by, created_at, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (org_id, email) DO UPDATE SET
       role = EXCLUDED.role,
       invited_by = EXCLUDED.invited_by,
       created_at = EXCLUDED.created_at,
       expires_at = EXCLUDED.expires_at
     RETURNING id, org_id AS "orgId", email, role, invited_by AS "invitedBy",
       created_at::text AS "createdAt", expires_at::text AS "expiresAt"`,
    [id, input.orgId, email, role, input.invitedBy, createdAt, expiresAt],
  );
  return result.rows[0]!;
}

export async function getOrganization(
  db: AuthDb,
  orgId: string,
): Promise<Organization | null> {
  const result = await db.client.query<Organization>(
    `SELECT id, name, created_at::text AS "createdAt" FROM organizations WHERE id = $1`,
    [orgId],
  );
  return result.rows[0] ?? null;
}

/** What the invitee needs to see before signing up (no inviter details). */
export type OrgInvitePreview = {
  email: string;
  role: string;
  orgName: string;
};

export async function getOrgInvitePreview(
  db: AuthDb,
  inviteId: string,
): Promise<OrgInvitePreview | null> {
  const result = await db.client.query<OrgInvitePreview>(
    `SELECT i.email AS email, i.role AS role, o.name AS "orgName"
     FROM org_invites i
     JOIN organizations o ON o.id = i.org_id
     WHERE i.id = $1`,
    [inviteId],
  );
  return result.rows[0] ?? null;
}

export async function listOrgInvites(
  db: AuthDb,
  orgId: string,
): Promise<OrgInvite[]> {
  const result = await db.client.query<OrgInvite>(
    `SELECT id, org_id AS "orgId", email, role, invited_by AS "invitedBy",
       created_at::text AS "createdAt", expires_at::text AS "expiresAt"
     FROM org_invites WHERE org_id = $1 ORDER BY LOWER(email) ASC`,
    [orgId],
  );
  return result.rows;
}

export async function deleteOrgInvite(
  db: AuthDb,
  orgId: string,
  inviteId: string,
): Promise<boolean> {
  const result = await db.client.query(
    `DELETE FROM org_invites WHERE org_id = $1 AND id = $2`,
    [orgId, inviteId],
  );
  return (result.rowCount ?? 0) > 0;
}

/** Auto-join any organizations that have a pending invite for this email. */
export async function acceptPendingInvitesForUser(
  db: AuthDb,
  userId: string,
  email: string,
): Promise<number> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return 0;

  const result = await db.client.query<{
    id: string;
    orgId: string;
    role: string;
    expiresAt: string | null;
  }>(
    `SELECT id, org_id AS "orgId", role, expires_at::text AS "expiresAt"
     FROM org_invites WHERE LOWER(email) = $1`,
    [normalized],
  );
  const now = Date.now();
  let accepted = 0;

  for (const invite of result.rows) {
    if (invite.expiresAt && Date.parse(invite.expiresAt) < now) {
      await deleteOrgInvite(db, invite.orgId, invite.id);
      continue;
    }
    await addOrgMember(db, invite.orgId, userId, invite.role);
    await deleteOrgInvite(db, invite.orgId, invite.id);
    accepted += 1;
  }
  return accepted;
}

export async function listOrgsForUser(
  db: AuthDb,
  userId: string,
): Promise<OrgMembership[]> {
  const result = await db.client.query<{
    id: string;
    name: string;
    role: string;
  }>(
    `SELECT o.id AS id, o.name AS name, m.role AS role
     FROM org_members m
     JOIN organizations o ON o.id = m.org_id
     WHERE m.user_id = $1
     ORDER BY LOWER(o.name) ASC`,
    [userId],
  );
  return result.rows;
}

export type OrgMember = {
  userId: string;
  email: string;
  name: string;
  role: string;
};

export type OrgInvite = {
  id: string;
  orgId: string;
  email: string;
  role: string;
  invitedBy: string;
  createdAt: string;
  expiresAt: string | null;
};

export type OrgDomainClaim = {
  domain: string;
  orgId: string;
  claimedAt: string;
};

/** List members of an org (joined to Better Auth `user` for email/name). */
export async function listOrgMembers(
  db: AuthDb,
  orgId: string,
): Promise<OrgMember[]> {
  const result = await db.client.query<OrgMember>(
    `SELECT m.user_id AS "userId", u.email AS email, u.name AS name, m.role AS role
     FROM org_members m
     JOIN "user" u ON u.id = m.user_id
     WHERE m.org_id = $1
     ORDER BY LOWER(u.email) ASC`,
    [orgId],
  );
  return result.rows;
}

/** Set (replace) a member's org role. Member must already belong to the org. */
export async function setOrgMemberRole(
  db: AuthDb,
  orgId: string,
  userId: string,
  role: string,
): Promise<boolean> {
  const trimmed = role.trim();
  if (!trimmed) {
    throw new Error('role required');
  }

  const result = await db.client.query(
    `UPDATE org_members SET role = $1 WHERE org_id = $2 AND user_id = $3`,
    [trimmed, orgId, userId],
  );
  return (result.rowCount ?? 0) > 0;
}

/**
 * Remove a member from an org and clear their active-org pointer when it
 * referenced this org. Returns false when the user was not a member.
 */
export async function removeOrgMember(
  db: AuthDb,
  orgId: string,
  userId: string,
): Promise<boolean> {
  const result = await db.client.query(
    `DELETE FROM org_members WHERE org_id = $1 AND user_id = $2`,
    [orgId, userId],
  );
  await db.client.query(
    `DELETE FROM user_active_org WHERE user_id = $1 AND org_id = $2`,
    [userId, orgId],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function isOrgMember(
  db: AuthDb,
  userId: string,
  orgId: string,
): Promise<boolean> {
  const result = await db.client.query(
    `SELECT 1 AS ok FROM org_members WHERE org_id = $1 AND user_id = $2 LIMIT 1`,
    [orgId, userId],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function setActiveOrg(
  db: AuthDb,
  userId: string,
  orgId: string,
): Promise<void> {
  await db.client.query(
    `INSERT INTO user_active_org (user_id, org_id) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET org_id = EXCLUDED.org_id`,
    [userId, orgId],
  );
}

export async function getActiveOrgId(
  db: AuthDb,
  userId: string,
): Promise<string | null> {
  const result = await db.client.query<{ org_id: string }>(
    `SELECT org_id FROM user_active_org WHERE user_id = $1 LIMIT 1`,
    [userId],
  );
  return result.rows[0]?.org_id ?? null;
}

/**
 * Resolve the user's active org: stored preference if still a member,
 * otherwise first membership (and persist), otherwise null.
 */
export async function resolveActiveOrgId(
  db: AuthDb,
  userId: string,
): Promise<string | null> {
  const memberships = await listOrgsForUser(db, userId);
  if (memberships.length === 0) {
    return null;
  }

  const stored = await getActiveOrgId(db, userId);
  if (stored && memberships.some((m) => m.id === stored)) {
    return stored;
  }

  const fallback = memberships[0]!.id;
  await setActiveOrg(db, userId, fallback);
  return fallback;
}

/**
 * Ensure a named demo org exists and the user is a member.
 * `memberRole` defaults to org_admin when creating the org; when joining an
 * existing org, pass an explicit role (e.g. `org_member`) so demos stay accurate.
 */
export async function ensureDemoOrgMembership(
  db: AuthDb,
  userId: string,
  orgName = DEMO_ORG_NAME,
  memberRole: string = ORG_ROLE_ORG_ADMIN,
): Promise<string> {
  const result = await db.client.query<{ id: string }>(
    `SELECT id FROM organizations WHERE name = $1 LIMIT 1`,
    [orgName],
  );
  const orgId = result.rows[0]?.id ?? null;

  if (!orgId) {
    const created = await createOrganization(db, {
      name: orgName,
      creatorUserId: userId,
      role: memberRole,
    });
    return created.id;
  }

  if (!(await isOrgMember(db, userId, orgId))) {
    await db.client.query(
      `INSERT INTO org_members (org_id, user_id, role) VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING`,
      [orgId, userId, memberRole],
    );
  }

  const active = await getActiveOrgId(db, userId);
  if (!active) {
    await setActiveOrg(db, userId, orgId);
  }
  return orgId;
}

export async function countOrganizations(db: AuthDb): Promise<number> {
  const result = await db.client.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n FROM organizations`,
  );
  return Number(result.rows[0]?.n ?? 0);
}

export async function listAllOrganizations(
  db: AuthDb,
): Promise<Organization[]> {
  const result = await db.client.query<Organization>(
    `SELECT id, name, created_at::text AS "createdAt"
     FROM organizations ORDER BY LOWER(name) ASC`,
  );
  return result.rows;
}

export async function claimOrgDomain(
  db: AuthDb,
  orgId: string,
  domain: string,
): Promise<OrgDomainClaim | null> {
  const normalized = domain.trim().toLowerCase();
  if (!normalized) return null;
  const claimedAt = nowIso();
  const result = await db.client.query<OrgDomainClaim>(
    `INSERT INTO org_domains (domain, org_id, claimed_at) VALUES ($1, $2, $3)
     ON CONFLICT (domain) DO NOTHING
     RETURNING domain, org_id AS "orgId", claimed_at::text AS "claimedAt"`,
    [normalized, orgId, claimedAt],
  );
  return result.rows[0] ?? null;
}

export async function findOrgByDomain(
  db: AuthDb,
  domain: string,
): Promise<Organization | null> {
  const normalized = domain.trim().toLowerCase();
  if (!normalized) return null;
  const result = await db.client.query<Organization>(
    `SELECT o.id, o.name, o.created_at::text AS "createdAt"
     FROM org_domains d
     JOIN organizations o ON o.id = d.org_id
     WHERE d.domain = $1
     LIMIT 1`,
    [normalized],
  );
  return result.rows[0] ?? null;
}

/**
 * Find an org by exact name (case-insensitive) when there is exactly one match.
 * Used to soft-claim domains for orgs created before `org_domains` existed.
 */
export async function listOrgDomains(
  db: AuthDb,
  orgId: string,
): Promise<OrgDomainClaim[]> {
  const result = await db.client.query<OrgDomainClaim>(
    `SELECT domain, org_id AS "orgId", claimed_at::text AS "claimedAt"
     FROM org_domains WHERE org_id = $1 ORDER BY domain ASC`,
    [orgId],
  );
  return result.rows;
}
