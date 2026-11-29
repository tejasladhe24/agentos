import { ORG_ROLE_ORG_ADMIN } from './org-roles';
import {
  acceptPendingInvitesForUser,
  claimOrgDomain,
  createOrganization,
  findOrgByDomain,
  listOrgsForUser,
  type Organization,
} from './org-store';
import type { AuthDb } from './rbac-store';

/** Mailbox providers: an address here says nothing about the person's company. */
const GENERIC_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'pm.me',
  'gmx.com',
  'gmx.net',
  'gmx.de',
  'mail.com',
  'zoho.com',
  'yandex.com',
  'yandex.ru',
  'ymail.com',
  'rocketmail.com',
  'fastmail.com',
  'hey.com',
  'tutanota.com',
  'tuta.io',
  'qq.com',
  '163.com',
  '126.com',
  'rediffmail.com',
  'web.de',
  'mail.ru',
]);

/** `yahoo.com`, `hotmail.co.uk`, `outlook.in`, `yahoo.com.br`, … */
const REGIONAL_PROVIDER =
  /^(?:yahoo|hotmail|outlook)\.(?:com|net|[a-z]{2}|(?:co|com)\.[a-z]{2})$/;

/** Second-level labels that sit under a country TLD (`acme.co.uk`). */
const COUNTRY_SECOND_LEVEL = new Set([
  'co',
  'com',
  'org',
  'net',
  'gov',
  'edu',
  'ac',
  'or',
  'ne',
]);

const FALLBACK_ORG_NAME = 'My Org';

export function isGenericEmailDomain(domain: string): boolean {
  const d = domain.trim().toLowerCase();
  return GENERIC_EMAIL_DOMAINS.has(d) || REGIONAL_PROVIDER.test(d);
}

export function emailParts(email: string): { local: string; domain: string } {
  const trimmed = email.trim().toLowerCase();
  const at = trimmed.lastIndexOf('@');
  if (at < 0) return { local: trimmed, domain: '' };
  return { local: trimmed.slice(0, at), domain: trimmed.slice(at + 1) };
}

function capitalize(word: string): string {
  return word ? word.charAt(0).toUpperCase() + word.slice(1) : word;
}

/** First name for `<First name>'s Org`: the account name, else the email local part. */
function firstNameOf(name: string, local: string): string {
  // Sign-up falls back to the email local part when no name was typed, so a
  // name like `jane.doe` should read as `Jane`. Hyphens stay (`Mary-Jane`).
  const fromName = (name.trim().split(/\s+/)[0] ?? '')
    .split(/[._+]/)[0]!
    .replace(/\d+$/, '');
  if (fromName) return capitalize(fromName);
  return capitalize((local.split(/[._+-]/)[0] ?? '').replace(/\d+$/, ''));
}

/** Company label of a domain: `example.com` → `example`, `acme.co.uk` → `acme`. */
function companyLabelOf(domain: string): string {
  const labels = domain.split('.').filter(Boolean);
  if (labels.length < 2) return labels[0] ?? '';
  const tld = labels[labels.length - 1]!;
  const second = labels[labels.length - 2]!;
  if (
    labels.length >= 3 &&
    tld.length === 2 &&
    COUNTRY_SECOND_LEVEL.has(second)
  ) {
    return labels[labels.length - 3]!;
  }
  return second;
}

/**
 * Name of the org created for a user who signs up without an invite.
 *
 * - Mailbox provider (`@gmail.com`): `<First name>'s Org`.
 * - Company domain (`@example.com`): `Example`.
 */
export function defaultOrgNameFor(user: {
  name: string;
  email: string;
}): string {
  const { local, domain } = emailParts(user.email);

  if (domain && !isGenericEmailDomain(domain)) {
    const company = companyLabelOf(domain)
      .split(/[-_]+/)
      .filter(Boolean)
      .map(capitalize)
      .join(' ');
    if (company) return company;
  }

  const first = firstNameOf(user.name, local);
  return first ? `${first}'s Org` : FALLBACK_ORG_NAME;
}

export type JoinCandidate = {
  orgId: string;
  orgName: string;
  domain: string;
};

export type ProvisionedOrg = {
  /** Pending invites for the user's email that were accepted. */
  acceptedInvites: number;
  /** The org created for the user, or null when they already belonged to one. */
  defaultOrg: Organization | null;
  /**
   * When a company-domain org already exists and the user has no membership,
   * they should request to join instead of creating a new org.
   */
  joinCandidate: JoinCandidate | null;
};

const inflight = new Map<string, Promise<ProvisionedOrg>>();

/**
 * Resolve a company-domain join target from explicit domain claims only.
 */
export async function resolveDomainJoinCandidate(
  db: AuthDb,
  user: { name: string; email: string },
): Promise<JoinCandidate | null> {
  const { domain } = emailParts(user.email);
  if (!domain || isGenericEmailDomain(domain)) return null;

  const existing = await findOrgByDomain(db, domain);
  if (!existing) return null;
  return { orgId: existing.id, orgName: existing.name, domain };
}

async function provision(
  db: AuthDb,
  user: { id: string; email: string; name: string },
): Promise<ProvisionedOrg> {
  const acceptedInvites = await acceptPendingInvitesForUser(
    db,
    user.id,
    user.email,
  );
  const orgs = await listOrgsForUser(db, user.id);
  if (orgs.length > 0) {
    return { acceptedInvites, defaultOrg: null, joinCandidate: null };
  }

  const joinCandidate = await resolveDomainJoinCandidate(db, user);
  if (joinCandidate) {
    return { acceptedInvites, defaultOrg: null, joinCandidate };
  }

  const { domain } = emailParts(user.email);
  const defaultOrg = await createOrganization(db, {
    name: defaultOrgNameFor(user),
    creatorUserId: user.id,
    role: ORG_ROLE_ORG_ADMIN,
  });

  if (domain && !isGenericEmailDomain(domain)) {
    await claimOrgDomain(db, defaultOrg.id, domain);
  }

  return { acceptedInvites, defaultOrg, joinCandidate: null };
}

/**
 * Make sure a verified user belongs to an organization — or has a join path.
 *
 * 1. Accept any pending invite for their email (the invited org becomes active).
 * 2. If they still have no org and a company-domain org exists → join candidate.
 * 3. Otherwise create their default org as `org_admin` (and claim the domain).
 *
 * Safe to call repeatedly: a user who already has an org is left alone.
 * Concurrent calls for one user share a single run, so a double click or two
 * tabs cannot create two default orgs.
 */
export function provisionUserOrg(
  db: AuthDb,
  user: { id: string; email: string; name: string },
): Promise<ProvisionedOrg> {
  const running = inflight.get(user.id);
  if (running) return running;
  const run = provision(db, user).finally(() => {
    inflight.delete(user.id);
  });
  inflight.set(user.id, run);
  return run;
}
