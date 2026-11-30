import { appendEntry } from '@agentos/core/api/audit';
import {
  deleteSecret,
  purgeUserSecrets,
  putSecret,
} from '@agentos/core/api/secrets';
import type { OrgAdminCapability } from '@agentos/core/config';
import { checkSeatLimit, createDbPlansStore } from '@agentos/core/plans';

import {
  ORG_ROLE_MEMBER,
  PERMISSION_ROLES_MANAGE,
  SYSTEM_ADMIN_ROLE,
} from './constants';
import { invalidateUsersPermissionCache } from './invalidate-permission-cache';
import type { AuthContext } from './create-auth';
import {
  emailParts,
  isGenericEmailDomain,
  provisionUserOrg,
  resolveDomainJoinCandidate,
  type JoinCandidate,
} from './default-org';
import { buildInviteUrl, renderOrgInviteEmail } from './email-verification';
import {
  apiErrorResponse,
  cookieHeaderFrom,
  forwardAuthFailure,
  json,
  mergeSetCookie,
  readJsonBody,
} from './http';
import { isSystemAdmin } from './operator-store';
import {
  isCanonicalOrgMembershipRole,
  isOrgAdminRole,
  ORG_ROLE_ORG_ADMIN,
  type OrgMembershipRole,
} from './org-roles';
import {
  createOrgJoinApproval,
  findPendingOrgJoinForUser,
} from './org-join-hitl';
import {
  addOrgMember,
  claimOrgDomain,
  countOrganizations,
  createOrgInvite,
  createOrganization,
  deleteOrgInvite,
  deleteOrganization,
  findOrgByDomain,
  findUserByEmail,
  getOrganization,
  getOrgInvitePreview,
  isOrgMember,
  listAllOrganizations,
  listOrgDomains,
  listOrgInvites,
  listOrgMembers,
  listOrgsForUser,
  removeOrgMember,
  resolveActiveOrgId,
  setActiveOrg,
  setOrgMemberRole,
  updateOrganization,
} from './org-store';
import {
  handleImpersonationStart,
  handleImpersonationStop,
  readImpersonatedBy,
} from './impersonation';
import { cacheGetAllowed, cacheSetAllowed } from './permission-cache';
import { loadPermissionCatalog } from './permission-catalog';
import {
  handleCreatePermissionGroup,
  handleEffectivePermissions,
  handleListPermissionGroups,
} from './permission-groups-routes';
import { removeUserFromAllPermissionGroups } from './permission-groups-store';
import {
  deleteRole,
  listRolePermissions,
  listRoles,
  listRolesForUser,
  setRolePermissions,
  userHasPermission,
} from './rbac-store';
import { canOrgAdmin } from './tenancy-policy';
import {
  deleteOrgSsoConnection,
  deleteOrgSsoDomain,
  findVerifiedOrgSsoDomain,
  getOrgSsoConnectionByProviderId,
  getOrgSsoPolicy,
  listOrgSsoConnections,
  listOrgSsoDomains,
  setOrgSsoRequired,
  upsertOrgSsoConnection,
  upsertOrgSsoDomain,
  verifyOrgSsoDomain,
  type OrgSsoProviderType,
} from './sso-org-store';

function parseAssignableOrgRole(raw: string): OrgMembershipRole | null {
  const trimmed = raw.trim();
  if (!isCanonicalOrgMembershipRole(trimmed)) return null;
  return trimmed as OrgMembershipRole;
}

type AuthSession = NonNullable<
  Awaited<ReturnType<AuthContext['auth']['api']['getSession']>>
>;

export type AuthRouteHandler = (
  ctx: AuthContext,
  request: Request,
  path: string,
) => Promise<Response>;

async function requireSession(ctx: AuthContext, request: Request) {
  return ctx.auth.api.getSession({ headers: request.headers });
}

async function sessionPayload(ctx: AuthContext, session: AuthSession) {
  const systemAdmin = await isSystemAdmin(ctx.db, session.user.id);
  const orgs = systemAdmin
    ? (await listAllOrganizations(ctx.db)).map((o) => ({
        id: o.id,
        name: o.name,
        role: ORG_ROLE_ORG_ADMIN,
      }))
    : await listOrgsForUser(ctx.db, session.user.id);
  const orgId = await resolveActiveOrgId(ctx.db, session.user.id);
  const roles = await listRolesForUser(ctx.db, session.user.id, orgId);
  if (systemAdmin && !roles.includes(SYSTEM_ADMIN_ROLE)) {
    roles.push(SYSTEM_ADMIN_ROLE);
  }

  let joinCandidate: JoinCandidate | null = null;
  // Membership list (not system_admin's all-orgs view) — join only when the
  // user belongs to no org yet.
  const memberships = await listOrgsForUser(ctx.db, session.user.id);
  if (memberships.length === 0) {
    joinCandidate = await resolveDomainJoinCandidate(ctx.db, session.user);
  }

  const pendingJoin = await findPendingOrgJoinForUser(ctx, session.user.id);

  const actorUserId = await readImpersonatedBy(ctx, session);
  let actor: { id: string; email: string; name: string } | null = null;
  if (actorUserId) {
    const actorRow = await ctx.db.client.query<{
      id: string;
      email: string;
      name: string;
    }>(`SELECT id, email, name FROM "user" WHERE id = $1 LIMIT 1`, [
      actorUserId,
    ]);
    actor = actorRow.rows[0] ?? { id: actorUserId, email: '', name: '' };
  }

  return {
    user: {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
    },
    session: {
      id: session.session.id,
      expiresAt: session.session.expiresAt,
    },
    roles,
    orgId,
    orgs,
    isSystemAdmin: systemAdmin,
    /** @deprecated Prefer `isSystemAdmin` (ticket 155). */
    isOperator: systemAdmin,
    tenancy: ctx.tenancy,
    joinCandidate,
    pendingJoinRequest: pendingJoin,
    impersonating: Boolean(actorUserId),
    actorUserId: actorUserId ?? null,
    actor,
  };
}

async function requireOrgCapability(
  ctx: AuthContext,
  request: Request,
  capability: OrgAdminCapability,
  orgIdOverride?: string,
  options?: { permission?: string },
): Promise<
  | { ok: true; session: AuthSession; orgId: string; isOperator: boolean }
  | { ok: false; response: Response }
> {
  const session = await requireSession(ctx, request);
  if (!session) {
    return {
      ok: false,
      response: json({ error: 'unauthenticated' }, { status: 401 }),
    };
  }
  const orgId =
    orgIdOverride?.trim() ||
    (await resolveActiveOrgId(ctx.db, session.user.id));
  if (!orgId) {
    return {
      ok: false,
      response: json({ error: 'forbidden' }, { status: 403 }),
    };
  }
  const operator = await isSystemAdmin(ctx.db, session.user.id);
  const allowed = await canOrgAdmin({
    db: ctx.db,
    userId: session.user.id,
    orgId,
    capability,
    tenancy: ctx.tenancy,
    isOperator: operator,
  });
  if (!allowed) {
    return {
      ok: false,
      response: json({ error: 'forbidden' }, { status: 403 }),
    };
  }
  if (options?.permission) {
    const hasPerm = await userHasPermission(
      ctx.db,
      session.user.id,
      options.permission,
      orgId,
    );
    if (!hasPerm && !operator) {
      return {
        ok: false,
        response: json({ error: 'forbidden' }, { status: 403 }),
      };
    }
  }
  return { ok: true, session, orgId, isOperator: operator };
}

/** Merge Set-Cookie from an auth response into request headers for getSession. */
function headersWithAuthCookies(
  request: Request,
  authResponse: Response,
): Headers {
  const h = new Headers(request.headers);
  const cookie = cookieHeaderFrom(authResponse);
  if (cookie) h.set('cookie', cookie);
  return h;
}

function normalizedDomainFrom(input: {
  email?: string;
  domain?: string;
}): string {
  if (input.domain?.trim()) return input.domain.trim().toLowerCase();
  const email = input.email?.trim().toLowerCase() ?? '';
  const at = email.lastIndexOf('@');
  return at > 0 ? email.slice(at + 1) : '';
}

function parseOrgSsoProviderType(value: unknown): OrgSsoProviderType | null {
  if (value === 'oidc' || value === 'saml') return value;
  return null;
}

function ssoSecretKey(orgId: string, providerId: string): string {
  return `auth/sso/${orgId}/${providerId}/client-secret`;
}

/** Better Auth error code for an unverified credential sign-in. */
const EMAIL_NOT_VERIFIED = 'EMAIL_NOT_VERIFIED';

/**
 * Returned before any account or token is created when no real email provider
 * is configured. Without this, sign-up would succeed, the mail would never
 * leave the server, and the account could not sign in.
 */
const EMAIL_DELIVERY_UNAVAILABLE = 'EMAIL_DELIVERY_UNAVAILABLE';

function emailDeliveryUnavailable(): Response {
  return json(
    {
      error:
        'Email delivery is not configured on this server. Set AGENT_OS_EXT_NOTIFICATIONS_EMAIL_PROVIDER, _API_KEY, and _FROM, then try again.',
      code: EMAIL_DELIVERY_UNAVAILABLE,
    },
    { status: 503 },
  );
}

/** Read `code` from a Better Auth error body without consuming the response. */
async function errorCodeOf(response: Response): Promise<string | undefined> {
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { code?: unknown } | null;
  return typeof body?.code === 'string' ? body.code : undefined;
}

async function sessionJsonFromAuthResponse(
  ctx: AuthContext,
  request: Request,
  authResponse: Response,
  messages: { failure: string; missingSession: string },
  /** Runs once the session exists, before the payload (orgs) is read. */
  onSession?: (session: AuthSession) => Promise<void>,
): Promise<Response> {
  if (!authResponse.ok) {
    return forwardAuthFailure(authResponse, messages.failure);
  }

  const outHeaders = new Headers();
  mergeSetCookie(authResponse.headers, outHeaders);

  const session = await ctx.auth.api.getSession({
    headers: headersWithAuthCookies(request, authResponse),
  });
  if (!session) {
    return json(
      { error: messages.missingSession },
      { status: 500, headers: outHeaders },
    );
  }
  await onSession?.(session);
  return json(await sessionPayload(ctx, session), {
    status: 200,
    headers: outHeaders,
  });
}

// --- Route handlers -------------------------------------------------------

export async function handleHealth(): Promise<Response> {
  return json({ ok: true });
}

export async function handleSession(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const session = await requireSession(ctx, request);
  if (!session) {
    return json(
      {
        user: null,
        session: null,
        roles: [],
        orgId: null,
        orgs: [],
        isOperator: false,
        tenancy: ctx.tenancy,
        joinCandidate: null,
        pendingJoinRequest: null,
      },
      { status: 401 },
    );
  }
  return json(await sessionPayload(ctx, session));
}

export async function handleListOrgs(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const session = await requireSession(ctx, request);
  if (!session) {
    return json({ error: 'unauthenticated' }, { status: 401 });
  }
  const operator = await isSystemAdmin(ctx.db, session.user.id);
  const orgs = operator
    ? (await listAllOrganizations(ctx.db)).map((o) => ({
        id: o.id,
        name: o.name,
        role: ORG_ROLE_ORG_ADMIN,
      }))
    : await listOrgsForUser(ctx.db, session.user.id);
  const orgId = await resolveActiveOrgId(ctx.db, session.user.id);
  return json({
    orgs,
    orgId,
    isSystemAdmin: operator,
    isOperator: operator,
  });
}

const PROTECTED_ROLES = new Set(['system_admin', 'org_admin', 'org_member']);

async function requireAuthenticatedOrg(
  ctx: AuthContext,
  request: Request,
): Promise<
  | { ok: true; session: AuthSession; orgId: string }
  | { ok: false; response: Response }
> {
  const session = await requireSession(ctx, request);
  if (!session) {
    return {
      ok: false,
      response: json({ error: 'unauthenticated' }, { status: 401 }),
    };
  }
  const orgId = await resolveActiveOrgId(ctx.db, session.user.id);
  if (!orgId) {
    return {
      ok: false,
      response: json({ error: 'forbidden' }, { status: 403 }),
    };
  }
  return { ok: true, session, orgId };
}

export async function handleCreateOrg(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const session = await requireSession(ctx, request);
  if (!session) {
    return json({ error: 'unauthenticated' }, { status: 401 });
  }
  const operator = await isSystemAdmin(ctx.db, session.user.id);
  if (ctx.tenancy.orgs === 'single') {
    const count = await countOrganizations(ctx.db);
    if (count >= 1) {
      return json(
        { error: 'single-org deployment: organization already exists' },
        { status: 403 },
      );
    }
  }
  const memberships = await listOrgsForUser(ctx.db, session.user.id);
  if (!operator && memberships.length > 0) {
    let allowed = false;
    for (const m of memberships) {
      if (
        await canOrgAdmin({
          db: ctx.db,
          userId: session.user.id,
          orgId: m.id,
          capability: 'members',
          tenancy: ctx.tenancy,
          isOperator: false,
        })
      ) {
        allowed = true;
        break;
      }
    }
    if (!allowed) {
      return json({ error: 'forbidden' }, { status: 403 });
    }
  }
  const body = await readJsonBody(request);
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (!name) {
    return json({ error: 'name required' }, { status: 400 });
  }
  try {
    const org = await createOrganization(ctx.db, {
      name,
      creatorUserId: session.user.id,
      role: ORG_ROLE_ORG_ADMIN,
    });
    const { domain } = emailParts(session.user.email);
    if (domain && !isGenericEmailDomain(domain)) {
      await claimOrgDomain(ctx.db, org.id, domain);
    }
    return json({
      org,
      ...(await sessionPayload(ctx, session)),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'create organization failed';
    return json({ error: message }, { status: 400 });
  }
}

export async function handleUpdateOrg(
  ctx: AuthContext,
  request: Request,
  path: string,
): Promise<Response> {
  const session = await requireSession(ctx, request);
  if (!session) {
    return json({ error: 'unauthenticated' }, { status: 401 });
  }
  const targetOrgId = decodeURIComponent(path.slice('/orgs/'.length)).trim();
  if (!targetOrgId) {
    return json({ error: 'orgId required' }, { status: 400 });
  }
  const operator = await isSystemAdmin(ctx.db, session.user.id);
  const allowed = await canOrgAdmin({
    db: ctx.db,
    userId: session.user.id,
    orgId: targetOrgId,
    capability: 'members',
    tenancy: ctx.tenancy,
    isOperator: operator,
  });
  if (!allowed) {
    return json({ error: 'forbidden' }, { status: 403 });
  }
  const body = await readJsonBody(request);
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (!name) {
    return json({ error: 'name required' }, { status: 400 });
  }
  try {
    const org = await updateOrganization(ctx.db, targetOrgId, name);
    if (!org) {
      return json({ error: 'organization not found' }, { status: 404 });
    }
    return json({
      org,
      ...(await sessionPayload(ctx, session)),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'update organization failed';
    return json({ error: message }, { status: 400 });
  }
}

export async function handleDeleteOrg(
  ctx: AuthContext,
  request: Request,
  path: string,
): Promise<Response> {
  const session = await requireSession(ctx, request);
  if (!session) {
    return json({ error: 'unauthenticated' }, { status: 401 });
  }
  const targetOrgId = decodeURIComponent(path.slice('/orgs/'.length)).trim();
  if (!targetOrgId) {
    return json({ error: 'orgId required' }, { status: 400 });
  }
  const operator = await isSystemAdmin(ctx.db, session.user.id);
  const allowed = await canOrgAdmin({
    db: ctx.db,
    userId: session.user.id,
    orgId: targetOrgId,
    capability: 'members',
    tenancy: ctx.tenancy,
    isOperator: operator,
  });
  if (!allowed) {
    return json({ error: 'forbidden' }, { status: 403 });
  }
  const orgs = await listOrgsForUser(ctx.db, session.user.id);
  if (orgs.length <= 1 && orgs.some((o) => o.id === targetOrgId)) {
    return json(
      { error: 'cannot delete the only organization' },
      { status: 409 },
    );
  }
  const deleted = await deleteOrganization(ctx.db, targetOrgId);
  if (!deleted) {
    return json({ error: 'organization not found' }, { status: 404 });
  }
  return json({
    deleted: targetOrgId,
    ...(await sessionPayload(ctx, session)),
  });
}

export async function handleSwitchOrg(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const session = await requireSession(ctx, request);
  if (!session) {
    return json({ error: 'unauthenticated' }, { status: 401 });
  }
  const operator = await isSystemAdmin(ctx.db, session.user.id);
  if (!ctx.tenancy.orgSwitching && !operator) {
    return json({ error: 'org switching disabled' }, { status: 403 });
  }
  const body = await readJsonBody(request);
  const orgId = typeof body?.orgId === 'string' ? body.orgId.trim() : '';
  if (!orgId) {
    return json({ error: 'orgId required' }, { status: 400 });
  }
  const member = await isOrgMember(ctx.db, session.user.id, orgId);
  if (!member && !operator) {
    return json({ error: 'forbidden' }, { status: 403 });
  }
  if (!member && operator) {
    const org = await getOrganization(ctx.db, orgId);
    if (!org) {
      return json({ error: 'organization not found' }, { status: 404 });
    }
    try {
      await appendEntry(
        {
          action: 'auth.operator.enter_org',
          actor: session.user.email,
          resource: orgId,
          meta: { orgName: org.name, userId: session.user.id },
        },
        Bun.env,
        { orgId },
      );
    } catch {
      // Audit is best-effort; enter still proceeds.
    }
  }
  await setActiveOrg(ctx.db, session.user.id, orgId);
  return json(await sessionPayload(ctx, session));
}

export async function handleSignIn(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const body = await readJsonBody(request);
  const email = typeof body?.email === 'string' ? body.email : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!email || !password) {
    return json({ error: 'email and password required' }, { status: 400 });
  }
  const domain = normalizedDomainFrom({ email });
  if (domain) {
    const mapped = await findVerifiedOrgSsoDomain(ctx.db, domain);
    if (mapped) {
      const policy = await getOrgSsoPolicy(ctx.db, mapped.orgId);
      if (policy.ssoRequired) {
        const user = await findUserByEmail(ctx.db, email);
        const operator = user ? await isSystemAdmin(ctx.db, user.id) : false;
        if (!operator) {
          return json(
            {
              error:
                'Password sign-in is disabled for this organization. Use SSO instead.',
              code: 'SSO_REQUIRED',
            },
            { status: 403 },
          );
        }
      }
    }
  }

  try {
    const response = await ctx.auth.api.signInEmail({
      body: { email, password },
      headers: request.headers,
      asResponse: true,
    });
    if (!response.ok && (await errorCodeOf(response)) === EMAIL_NOT_VERIFIED) {
      return json(
        { error: 'email not verified', code: EMAIL_NOT_VERIFIED },
        { status: 403 },
      );
    }
    // Heals accounts that have no org yet (created before default orgs, or
    // removed from every org) and accepts invites for users who sign in.
    return sessionJsonFromAuthResponse(
      ctx,
      request,
      response,
      {
        failure: 'sign-in failed',
        missingSession: 'sign-in succeeded but no session',
      },
      async (session) => {
        await provisionUserOrg(ctx.db, session.user);
      },
    );
  } catch (error) {
    return apiErrorResponse(error, 'sign-in failed', 401);
  }
}

export async function handleSignOut(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  try {
    const response = await ctx.auth.api.signOut({
      headers: request.headers,
      asResponse: true,
    });
    const outHeaders = new Headers();
    mergeSetCookie(response.headers, outHeaders);
    return json({ ok: true }, { status: 200, headers: outHeaders });
  } catch (error) {
    return apiErrorResponse(error, 'sign-out failed', 400);
  }
}

export async function handleSignUp(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const body = await readJsonBody(request);
  const email = typeof body?.email === 'string' ? body.email : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  const name =
    typeof body?.name === 'string' && body.name.trim()
      ? body.name.trim()
      : email.split('@')[0] || 'User';
  if (!email || !password) {
    return json({ error: 'email and password required' }, { status: 400 });
  }
  if (!ctx.emailConfigured) return emailDeliveryUnavailable();

  try {
    const response = await ctx.auth.api.signUpEmail({
      body: { email, password, name },
      headers: request.headers,
      asResponse: true,
    });

    const outHeaders = new Headers();
    mergeSetCookie(response.headers, outHeaders);

    if (!response.ok) {
      return forwardAuthFailure(response, 'sign-up failed');
    }

    // Verification required: Better Auth returns `token: null` and sends the
    // link. No session, so the caller must verify before signing in.
    const created = (await response
      .clone()
      .json()
      .catch(() => null)) as { token?: string | null } | null;
    if (created && created.token === null) {
      return json(
        { verificationRequired: true, email },
        { status: 200, headers: outHeaders },
      );
    }

    const session = await ctx.auth.api.getSession({
      headers: headersWithAuthCookies(request, response),
    });
    if (!session) {
      return json(
        { error: 'sign-up succeeded but no session' },
        { status: 500, headers: outHeaders },
      );
    }

    await provisionUserOrg(ctx.db, session.user);

    return json(await sessionPayload(ctx, session), {
      status: 200,
      headers: outHeaders,
    });
  } catch (error) {
    return apiErrorResponse(error, 'sign-up failed', 400);
  }
}

/** Query value the login page turns into a message (`/login?verify=…`). */
export type VerifyLinkOutcome = 'already' | 'expired' | 'invalid';

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * Better Auth redirects to `callbackURL` in every case: with `?error=<CODE>`
 * on failure, plain on "already verified". Point those at `/login?verify=…`
 * on the same origin. Non-redirect responses (no `callbackURL`) pass through.
 */
export function verifyWithoutSessionRedirect(response: Response): Response {
  const location = response.headers.get('location');
  if (!location || !REDIRECT_STATUSES.has(response.status)) return response;

  // Relative callbacks stay relative; absolute ones keep their origin.
  const placeholder = 'http://relative.invalid';
  const target = new URL(location, placeholder);
  const error = target.searchParams.get('error');
  const outcome: VerifyLinkOutcome = !error
    ? 'already'
    : /expired/i.test(error)
      ? 'expired'
      : 'invalid';

  const login = new URL('/login', target);
  login.searchParams.set('verify', outcome);
  const headers = new Headers(response.headers);
  headers.set(
    'location',
    target.origin === placeholder
      ? `${login.pathname}${login.search}`
      : login.toString(),
  );
  return new Response(null, { status: response.status, headers });
}

/**
 * `GET /verify-email?token=…` — Better Auth marks the account verified and,
 * with `autoSignInAfterVerification`, sets the session cookie before it
 * redirects to `callbackURL`.
 *
 * Sign-up no longer has a session to hang the default role and the user's org
 * on, so they run here, once the link has created a session: pending invites
 * are accepted, and a user with no invite gets their default org.
 */
export async function handleVerifyEmail(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const response = await ctx.auth.handler(request);
  // No session cookie: the token was expired, invalid, or already used (the
  // account may well be verified). Leave the caller's existing session alone
  // and send them to the login page with a reason, instead of the app root
  // where an anonymous visitor just bounces to a silent login form.
  if (!cookieHeaderFrom(response))
    return verifyWithoutSessionRedirect(response);

  const session = await ctx.auth.api.getSession({
    headers: headersWithAuthCookies(request, response),
  });
  if (session) {
    await provisionUserOrg(ctx.db, session.user);
  }
  return response;
}

/**
 * `POST /send-verification-email { email }`. Always `{ ok: true }` so the
 * endpoint does not reveal which addresses have accounts. Better Auth only
 * mails unverified accounts.
 */
export async function handleResendVerificationEmail(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const body = await readJsonBody(request);
  const email = typeof body?.email === 'string' ? body.email.trim() : '';
  if (!email) {
    return json({ error: 'email required' }, { status: 400 });
  }
  if (!ctx.emailConfigured) return emailDeliveryUnavailable();
  try {
    await ctx.auth.api.sendVerificationEmail({ body: { email } });
    return json({ ok: true });
  } catch (error) {
    return apiErrorResponse(error, 'resend verification failed', 400);
  }
}

export async function handleForgotPassword(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const body = await readJsonBody(request);
  const email = typeof body?.email === 'string' ? body.email : '';
  const redirectTo =
    typeof body?.redirectTo === 'string' && body.redirectTo
      ? body.redirectTo
      : undefined;
  if (!email) {
    return json({ error: 'email required' }, { status: 400 });
  }
  if (!ctx.emailConfigured) return emailDeliveryUnavailable();

  try {
    await ctx.auth.api.requestPasswordReset({
      body: {
        email,
        ...(redirectTo ? { redirectTo } : {}),
      },
      headers: request.headers,
    });
    return json({
      ok: true,
      message:
        'If this email exists in our system, check your email for the reset link',
    });
  } catch (error) {
    return apiErrorResponse(error, 'forgot-password failed', 400);
  }
}

export async function handleResetPassword(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const body = await readJsonBody(request);
  const token = typeof body?.token === 'string' ? body.token : '';
  const newPassword =
    typeof body?.newPassword === 'string' ? body.newPassword : '';
  if (!token || !newPassword) {
    return json({ error: 'token and newPassword required' }, { status: 400 });
  }

  try {
    await ctx.auth.api.resetPassword({
      body: { token, newPassword },
      headers: request.headers,
    });
    return json({ ok: true });
  } catch (error) {
    return apiErrorResponse(error, 'reset-password failed', 400);
  }
}

export async function handleUpdateProfile(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const session = await requireSession(ctx, request);
  if (!session) {
    return json({ error: 'unauthenticated' }, { status: 401 });
  }
  const body = await readJsonBody(request);
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (!name) {
    return json({ error: 'name required' }, { status: 400 });
  }

  try {
    const response = await ctx.auth.api.updateUser({
      body: { name },
      headers: request.headers,
      asResponse: true,
    });
    return sessionJsonFromAuthResponse(ctx, request, response, {
      failure: 'update-profile failed',
      missingSession: 'update-profile succeeded but no session',
    });
  } catch (error) {
    return apiErrorResponse(error, 'update-profile failed', 400);
  }
}

export async function handleChangePassword(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const session = await requireSession(ctx, request);
  if (!session) {
    return json({ error: 'unauthenticated' }, { status: 401 });
  }
  const body = await readJsonBody(request);
  const currentPassword =
    typeof body?.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword =
    typeof body?.newPassword === 'string' ? body.newPassword : '';
  if (!currentPassword || !newPassword) {
    return json(
      { error: 'currentPassword and newPassword required' },
      { status: 400 },
    );
  }

  try {
    const response = await ctx.auth.api.changePassword({
      body: {
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      },
      headers: request.headers,
      asResponse: true,
    });

    const outHeaders = new Headers();
    mergeSetCookie(response.headers, outHeaders);

    if (!response.ok) {
      return forwardAuthFailure(response, 'change-password failed');
    }

    return json({ ok: true }, { status: 200, headers: outHeaders });
  } catch (error) {
    return apiErrorResponse(error, 'change-password failed', 400);
  }
}

export async function handlePermissionsCheck(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const session = await requireSession(ctx, request);
  if (!session) {
    return json({ error: 'unauthenticated' }, { status: 401 });
  }
  const body = await readJsonBody(request);
  const permission =
    typeof body?.permission === 'string' ? body.permission : '';
  if (!permission) {
    return json({ error: 'permission required' }, { status: 400 });
  }

  const orgId = await resolveActiveOrgId(ctx.db, session.user.id);
  const cacheKeyUser = orgId ? `${session.user.id}:${orgId}` : session.user.id;

  if (ctx.permissionCache) {
    const cached = await cacheGetAllowed(
      ctx.permissionCache,
      cacheKeyUser,
      permission,
    );
    if (typeof cached === 'boolean') {
      return json({ allowed: cached, permission });
    }
  }

  const allowed = await userHasPermission(
    ctx.db,
    session.user.id,
    permission,
    orgId,
  );

  if (ctx.permissionCache) {
    await cacheSetAllowed(
      ctx.permissionCache,
      cacheKeyUser,
      permission,
      allowed,
    );
  }

  return json({ allowed, permission });
}

export async function handleListRoles(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const gate = await requireAuthenticatedOrg(ctx, request);
  if (!gate.ok) return gate.response;
  const roles = await listRoles(ctx.db);
  const roleSet = new Set(roles);
  const permissions = (await listRolePermissions(ctx.db)).filter((row) =>
    roleSet.has(row.role),
  );
  return json({ roles, permissions });
}

/** Aggregated meta.json permission catalogs (ticket 156). */
export async function handlePermissionCatalog(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const gate = await requireAuthenticatedOrg(ctx, request);
  if (!gate.ok) return gate.response;
  const catalog = await loadPermissionCatalog({
    appOrigin: ctx.appOrigin,
  });
  return json(catalog);
}

export async function handleDeleteRole(
  ctx: AuthContext,
  request: Request,
  path: string,
): Promise<Response> {
  const gate = await requireOrgCapability(ctx, request, 'roles', undefined, {
    permission: PERMISSION_ROLES_MANAGE,
  });
  if (!gate.ok) return gate.response;
  const role = decodeURIComponent(path.slice('/roles/'.length)).trim();
  if (!role) {
    return json({ error: 'role required' }, { status: 400 });
  }
  if (PROTECTED_ROLES.has(role)) {
    return json({ error: 'cannot delete built-in role' }, { status: 400 });
  }
  const deleted = await deleteRole(ctx.db, role);
  if (!deleted) {
    return json({ error: 'role not found' }, { status: 404 });
  }
  const roles = await listRoles(ctx.db);
  const permissions = await listRolePermissions(ctx.db);
  return json({ deleted: role, roles, permissions });
}

export async function handleListOrgMembers(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const gate = await requireAuthenticatedOrg(ctx, request);
  if (!gate.ok) return gate.response;
  const [members, invites] = await Promise.all([
    listOrgMembers(ctx.db, gate.orgId),
    listOrgInvites(ctx.db, gate.orgId),
  ]);
  return json({ orgId: gate.orgId, members, invites });
}

export async function handleInviteOrgMember(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const gate = await requireOrgCapability(ctx, request, 'members');
  if (!gate.ok) return gate.response;
  const body = await readJsonBody(request);
  const email =
    typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const rawRole =
    typeof body?.role === 'string' && body.role.trim()
      ? body.role.trim()
      : ORG_ROLE_MEMBER;
  const role = parseAssignableOrgRole(rawRole);
  if (!role) {
    return json(
      { error: 'role must be org_admin or org_member' },
      { status: 400 },
    );
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: 'valid email required' }, { status: 400 });
  }

  try {
    const current = await listOrgMembers(ctx.db, gate.orgId);
    const seat = await checkSeatLimit(
      createDbPlansStore(),
      gate.orgId,
      current.length,
      1,
    );
    if (!seat.ok) {
      return json(
        {
          error: seat.error,
          message: seat.message,
          limit: seat.limit,
          used: seat.used,
        },
        { status: 403 },
      );
    }
  } catch {
    // plans / db-store unavailable — do not block invites
  }

  const existingUser = await findUserByEmail(ctx.db, email);
  if (existingUser) {
    if (await isOrgMember(ctx.db, existingUser.id, gate.orgId)) {
      return json({ error: 'user is already a member' }, { status: 409 });
    }
    await addOrgMember(ctx.db, gate.orgId, existingUser.id, role);
    const [members, invites] = await Promise.all([
      listOrgMembers(ctx.db, gate.orgId),
      listOrgInvites(ctx.db, gate.orgId),
    ]);
    return json({ orgId: gate.orgId, status: 'added', members, invites });
  }

  const invite = await createOrgInvite(ctx.db, {
    orgId: gate.orgId,
    email,
    role,
    invitedBy: gate.session.user.email,
  });
  const emailSent = await sendInviteEmail(ctx, {
    inviteId: invite.id,
    orgId: gate.orgId,
    to: email,
    role,
    invitedBy: gate.session.user.name || gate.session.user.email,
  });
  const [members, invites] = await Promise.all([
    listOrgMembers(ctx.db, gate.orgId),
    listOrgInvites(ctx.db, gate.orgId),
  ]);
  return json({
    orgId: gate.orgId,
    status: 'invited',
    emailSent,
    invite,
    members,
    invites,
  });
}

/**
 * Email the invite link. The invite row is already stored, so a delivery
 * failure must not undo it: report `false` and let the admin follow up.
 */
async function sendInviteEmail(
  ctx: AuthContext,
  input: {
    inviteId: string;
    orgId: string;
    to: string;
    role: string;
    invitedBy: string;
  },
): Promise<boolean> {
  if (!ctx.emailConfigured) return false;
  try {
    const org = await getOrganization(ctx.db, input.orgId);
    await ctx.sendEmail(
      renderOrgInviteEmail({
        to: input.to,
        url: buildInviteUrl(ctx.appOrigin, input.inviteId),
        orgName: org?.name ?? 'an organization',
        role: input.role,
        invitedBy: input.invitedBy,
      }),
    );
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(
      `[agentos auth] invite email to ${input.to} failed: ${message}`,
    );
    return false;
  }
}

/**
 * `GET /invites/:id` (public). Tells the register / login pages which org the
 * link is for and which address to prefill. Unknown, revoked, or already
 * accepted invites are a plain 404.
 */
export async function handleGetInvite(
  ctx: AuthContext,
  _request: Request,
  path: string,
): Promise<Response> {
  const inviteId = decodeURIComponent(path.slice('/invites/'.length)).trim();
  const preview = inviteId ? await getOrgInvitePreview(ctx.db, inviteId) : null;
  if (!preview) {
    return json({ error: 'invite not found' }, { status: 404 });
  }
  return json(preview);
}

export async function handleRevokeOrgInvite(
  ctx: AuthContext,
  request: Request,
  path: string,
): Promise<Response> {
  const gate = await requireOrgCapability(ctx, request, 'members');
  if (!gate.ok) return gate.response;
  const inviteId = decodeURIComponent(
    path.slice('/orgs/invites/'.length),
  ).trim();
  if (!inviteId) {
    return json({ error: 'inviteId required' }, { status: 400 });
  }
  const deleted = await deleteOrgInvite(ctx.db, gate.orgId, inviteId);
  if (!deleted) {
    return json({ error: 'invite not found' }, { status: 404 });
  }
  const invites = await listOrgInvites(ctx.db, gate.orgId);
  return json({ orgId: gate.orgId, deleted: inviteId, invites });
}

export async function handleAssignOrgMemberRole(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const gate = await requireOrgCapability(ctx, request, 'members');
  if (!gate.ok) return gate.response;
  const body = await readJsonBody(request);
  const userId = typeof body?.userId === 'string' ? body.userId.trim() : '';
  const rawRole = typeof body?.role === 'string' ? body.role.trim() : '';
  if (!userId || !rawRole) {
    return json({ error: 'userId and role required' }, { status: 400 });
  }
  const role = parseAssignableOrgRole(rawRole);
  if (!role) {
    return json(
      { error: 'role must be org_admin or org_member' },
      { status: 400 },
    );
  }
  const updated = await setOrgMemberRole(ctx.db, gate.orgId, userId, role);
  if (!updated) {
    return json({ error: 'member not found' }, { status: 404 });
  }
  const members = await listOrgMembers(ctx.db, gate.orgId);
  return json({ orgId: gate.orgId, members });
}

async function purgeRemovedMember(input: {
  orgId: string;
  userId: string;
}): Promise<void> {
  try {
    await purgeUserSecrets(input.userId, input.orgId);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(
      `[agentos auth] user-owned secrets purge failed for removed member (org ${input.orgId}): ${message}`,
    );
  }
}

export async function handleRemoveOrgMember(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const gate = await requireOrgCapability(ctx, request, 'members');
  if (!gate.ok) return gate.response;
  const body = await readJsonBody(request);
  const userId = typeof body?.userId === 'string' ? body.userId.trim() : '';
  if (!userId) {
    return json({ error: 'userId required' }, { status: 400 });
  }
  if (userId === gate.session.user.id) {
    return json({ error: 'cannot remove yourself' }, { status: 400 });
  }

  const before = await listOrgMembers(ctx.db, gate.orgId);
  const target = before.find((m) => m.userId === userId);
  if (!target) {
    return json({ error: 'member not found' }, { status: 404 });
  }
  if (
    isOrgAdminRole(target.role) &&
    before.filter((m) => isOrgAdminRole(m.role)).length <= 1
  ) {
    return json({ error: 'cannot remove the last org admin' }, { status: 409 });
  }

  await removeOrgMember(ctx.db, gate.orgId, userId);
  await removeUserFromAllPermissionGroups(ctx.db, gate.orgId, userId);
  await (ctx.onMemberRemoved ?? purgeRemovedMember)({
    orgId: gate.orgId,
    userId,
  });

  const members = await listOrgMembers(ctx.db, gate.orgId);
  return json({ orgId: gate.orgId, removed: userId, members });
}

export async function handleSetRolePermissions(
  ctx: AuthContext,
  request: Request,
  path: string,
): Promise<Response> {
  const gate = await requireOrgCapability(ctx, request, 'roles', undefined, {
    permission: PERMISSION_ROLES_MANAGE,
  });
  if (!gate.ok) return gate.response;
  const role = decodeURIComponent(
    path.slice('/roles/'.length, -'/permissions'.length),
  ).trim();
  if (!role) {
    return json({ error: 'role required' }, { status: 400 });
  }
  const body = await readJsonBody(request);
  const permissions = Array.isArray(body?.permissions)
    ? body.permissions.filter((p): p is string => typeof p === 'string')
    : null;
  if (!permissions) {
    return json({ error: 'permissions array required' }, { status: 400 });
  }
  try {
    await setRolePermissions(ctx.db, role, permissions);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'update role permissions failed';
    return json({ error: message }, { status: 400 });
  }
  const members = await listOrgMembers(ctx.db, gate.orgId);
  await invalidateUsersPermissionCache(
    ctx,
    gate.orgId,
    members.map((m) => m.userId),
  );
  const catalog = await listRolePermissions(ctx.db);
  return json({
    role,
    permissions: catalog
      .filter((row) => row.role === role)
      .map((row) => row.permission),
  });
}

export async function handleSignInSso(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const body = await readJsonBody(request);
  const callbackURL =
    typeof body?.callbackURL === 'string' && body.callbackURL
      ? body.callbackURL
      : undefined;
  if (!callbackURL) {
    return json({ error: 'callbackURL required' }, { status: 400 });
  }

  try {
    let callbackOrigin: string;
    try {
      callbackOrigin = new URL(callbackURL).origin;
    } catch {
      return json({ error: 'invalid callbackURL' }, { status: 400 });
    }

    // auth.api.signInSSO does not enforce trustedOrigins — gate here.
    const trusted = ctx.auth.options.trustedOrigins;
    const allowedOrigins = new Set(
      Array.isArray(trusted)
        ? trusted.filter((o): o is string => typeof o === 'string')
        : [],
    );
    if (allowedOrigins.size > 0 && !allowedOrigins.has(callbackOrigin)) {
      return json({ error: 'untrusted callbackURL' }, { status: 400 });
    }

    const signInSSO = (
      ctx.auth.api as {
        signInSSO?: (args: {
          body: Record<string, unknown>;
          headers?: HeadersInit;
          asResponse?: boolean;
        }) => Promise<Response | { url?: string; redirect?: boolean }>;
      }
    ).signInSSO;
    if (!signInSSO) {
      return json({ error: 'SSO not available' }, { status: 501 });
    }

    let resolvedProviderId =
      typeof body?.providerId === 'string' ? body.providerId.trim() : '';
    const rawEmail = typeof body?.email === 'string' ? body.email : '';
    const rawDomain = typeof body?.domain === 'string' ? body.domain : '';
    const domain = normalizedDomainFrom({ email: rawEmail, domain: rawDomain });
    if (!resolvedProviderId && domain) {
      const mapped = await findVerifiedOrgSsoDomain(ctx.db, domain);
      if (mapped?.providerId) {
        resolvedProviderId = mapped.providerId;
      }
    }

    const ssoBody = {
      callbackURL,
      ...(rawEmail ? { email: rawEmail } : {}),
      ...(rawDomain ? { domain: rawDomain } : {}),
      ...(resolvedProviderId ? { providerId: resolvedProviderId } : {}),
      ...(typeof body?.providerType === 'string'
        ? { providerType: body.providerType }
        : {}),
      ...(typeof body?.errorCallbackURL === 'string'
        ? { errorCallbackURL: body.errorCallbackURL }
        : {}),
      ...(typeof body?.newUserCallbackURL === 'string'
        ? { newUserCallbackURL: body.newUserCallbackURL }
        : {}),
    };

    const response = (await signInSSO({
      body: ssoBody,
      headers: request.headers,
      asResponse: true,
    })) as Response;

    const outHeaders = new Headers();
    mergeSetCookie(response.headers, outHeaders);
    if (!response.ok) {
      return forwardAuthFailure(response, 'sign-in/sso failed');
    }
    const data = (await response.json()) as {
      url?: string;
      redirect?: boolean;
    };
    return json(data, { status: 200, headers: outHeaders });
  } catch (error) {
    return apiErrorResponse(error, 'sign-in/sso failed', 400);
  }
}

export async function handleRequestJoinOrg(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const session = await requireSession(ctx, request);
  if (!session) {
    return json({ error: 'unauthenticated' }, { status: 401 });
  }
  const body = await readJsonBody(request);
  const orgId = typeof body?.orgId === 'string' ? body.orgId.trim() : '';
  if (!orgId) {
    return json({ error: 'orgId required' }, { status: 400 });
  }
  if (await isOrgMember(ctx.db, session.user.id, orgId)) {
    return json({ error: 'already a member' }, { status: 409 });
  }
  const org = await getOrganization(ctx.db, orgId);
  if (!org) {
    return json({ error: 'organization not found' }, { status: 404 });
  }
  const { domain } = emailParts(session.user.email);
  if (!domain || isGenericEmailDomain(domain)) {
    return json(
      { error: 'company email required to request join' },
      { status: 400 },
    );
  }
  const claimed = await findOrgByDomain(ctx.db, domain);
  if (!claimed || claimed.id !== orgId) {
    return json(
      { error: 'email domain does not match organization' },
      { status: 403 },
    );
  }
  let approval;
  try {
    approval = await createOrgJoinApproval(ctx, {
      orgId,
      orgName: org.name,
      userId: session.user.id,
      email: session.user.email,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return json(
      { error: 'failed to create join approval', detail: message },
      { status: 502 },
    );
  }
  return json({
    request: {
      id: approval.id,
      orgId,
      orgName: org.name,
      status: approval.status,
    },
    ...(await sessionPayload(ctx, session)),
  });
}

export async function handleListOrgDomains(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const gate = await requireAuthenticatedOrg(ctx, request);
  if (!gate.ok) return gate.response;
  const domains = await listOrgDomains(ctx.db, gate.orgId);
  return json({ orgId: gate.orgId, domains });
}

type RegisterSsoInput = {
  providerId: string;
  domain: string;
  providerType: OrgSsoProviderType;
  issuer?: string;
  clientId?: string;
  clientSecret?: string;
  discoveryEndpoint?: string;
  samlMetadataUrl?: string;
};

async function registerSsoWithBetterAuth(
  ctx: AuthContext,
  request: Request,
  input: RegisterSsoInput,
): Promise<Response> {
  const payload: Record<string, unknown> = {
    providerId: input.providerId,
    domain: input.domain,
  };
  if (input.providerType === 'oidc') {
    payload.oidcConfig = {
      issuer: input.issuer,
      clientId: input.clientId,
      clientSecret: input.clientSecret,
      pkce: true,
      ...(input.discoveryEndpoint
        ? { discoveryEndpoint: input.discoveryEndpoint }
        : {}),
      scopes: ['openid', 'email', 'profile'],
    };
  } else {
    payload.samlConfig = {
      metadata: input.samlMetadataUrl,
    };
  }
  return ctx.auth.handler(
    new Request(new URL('/sso/register', request.url), {
      method: 'POST',
      headers: request.headers,
      body: JSON.stringify(payload),
    }),
  );
}

export async function handleListOrgSso(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const gate = await requireOrgCapability(ctx, request, 'sso');
  if (!gate.ok) return gate.response;
  const [connections, domains, policy] = await Promise.all([
    listOrgSsoConnections(ctx.db, gate.orgId),
    listOrgSsoDomains(ctx.db, gate.orgId),
    getOrgSsoPolicy(ctx.db, gate.orgId),
  ]);
  return json({
    orgId: gate.orgId,
    policy,
    connections: connections.map((c) => ({
      ...c,
      hasSecret: Boolean(c.secretKey),
      secretKey: undefined,
    })),
    domains,
  });
}

export async function handleCreateOrgSsoConnection(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const gate = await requireOrgCapability(ctx, request, 'sso');
  if (!gate.ok) return gate.response;
  const body = await readJsonBody(request);
  const providerType = parseOrgSsoProviderType(body?.providerType);
  const providerId =
    typeof body?.providerId === 'string'
      ? body.providerId.trim().toLowerCase()
      : '';
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const domain = normalizedDomainFrom({
    domain: typeof body?.domain === 'string' ? body.domain : '',
  });
  const rawDefaultRole =
    typeof body?.defaultRole === 'string' && body.defaultRole.trim()
      ? body.defaultRole.trim()
      : ORG_ROLE_MEMBER;
  const defaultRole = parseAssignableOrgRole(rawDefaultRole);
  if (!defaultRole) {
    return json(
      { error: 'defaultRole must be org_admin or org_member' },
      { status: 400 },
    );
  }
  if (!providerType || !providerId || !name || !domain) {
    return json(
      { error: 'providerType, providerId, name, and domain required' },
      { status: 400 },
    );
  }
  const issuer = typeof body?.issuer === 'string' ? body.issuer.trim() : '';
  const clientId =
    typeof body?.clientId === 'string' ? body.clientId.trim() : '';
  const clientSecret =
    typeof body?.clientSecret === 'string' ? body.clientSecret.trim() : '';
  const discoveryEndpoint =
    typeof body?.discoveryEndpoint === 'string'
      ? body.discoveryEndpoint.trim()
      : '';
  const samlMetadataUrl =
    typeof body?.samlMetadataUrl === 'string'
      ? body.samlMetadataUrl.trim()
      : '';
  if (providerType === 'oidc' && (!issuer || !clientId || !clientSecret)) {
    return json(
      { error: 'issuer, clientId, and clientSecret required for OIDC' },
      { status: 400 },
    );
  }
  if (providerType === 'saml' && !samlMetadataUrl) {
    return json(
      { error: 'samlMetadataUrl required for SAML' },
      { status: 400 },
    );
  }

  const secretKey =
    providerType === 'oidc' ? ssoSecretKey(gate.orgId, providerId) : null;
  if (secretKey && clientSecret) {
    await putSecret(secretKey, { value: clientSecret }, Bun.env, {
      orgId: gate.orgId,
      headers: request.headers,
    });
  }

  const registerRes = await registerSsoWithBetterAuth(ctx, request, {
    providerType,
    providerId,
    domain,
    issuer,
    clientId,
    clientSecret,
    discoveryEndpoint,
    samlMetadataUrl,
  });
  if (!registerRes.ok) {
    return forwardAuthFailure(registerRes, 'register sso provider failed');
  }

  const connection = await upsertOrgSsoConnection(ctx.db, {
    providerId,
    orgId: gate.orgId,
    name,
    providerType,
    issuer: issuer || null,
    clientId: clientId || null,
    discoveryEndpoint: discoveryEndpoint || null,
    samlMetadataUrl: samlMetadataUrl || null,
    secretKey,
    defaultRole,
    roleMappingJson:
      typeof body?.roleMappingJson === 'string' ? body.roleMappingJson : null,
    enabled: body?.enabled !== false,
  });
  return json({
    orgId: gate.orgId,
    connection: { ...connection, hasSecret: Boolean(connection.secretKey) },
  });
}

export async function handleDeleteOrgSsoConnection(
  ctx: AuthContext,
  request: Request,
  path: string,
): Promise<Response> {
  const gate = await requireOrgCapability(ctx, request, 'sso');
  if (!gate.ok) return gate.response;
  const providerId = decodeURIComponent(
    path.slice('/orgs/sso/connections/'.length),
  ).trim();
  if (!providerId)
    return json({ error: 'providerId required' }, { status: 400 });
  const connection = await getOrgSsoConnectionByProviderId(ctx.db, providerId);
  if (!connection || connection.orgId !== gate.orgId) {
    return json({ error: 'connection not found' }, { status: 404 });
  }
  const deleted = await deleteOrgSsoConnection(ctx.db, gate.orgId, providerId);
  if (!deleted) return json({ error: 'connection not found' }, { status: 404 });
  if (connection.secretKey) {
    await deleteSecret(connection.secretKey, Bun.env, {
      orgId: gate.orgId,
      headers: request.headers,
    });
  }
  return json({ orgId: gate.orgId, deleted: providerId });
}

export async function handleCreateOrgSsoDomain(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const gate = await requireOrgCapability(ctx, request, 'sso');
  if (!gate.ok) return gate.response;
  const body = await readJsonBody(request);
  const domain = normalizedDomainFrom({
    domain: typeof body?.domain === 'string' ? body.domain : '',
  });
  const providerId =
    typeof body?.providerId === 'string' ? body.providerId.trim() : null;
  if (!domain) return json({ error: 'domain required' }, { status: 400 });
  const next = await upsertOrgSsoDomain(ctx.db, {
    orgId: gate.orgId,
    domain,
    providerId,
  });
  return json({ orgId: gate.orgId, domain: next });
}

export async function handleVerifyOrgSsoDomain(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const gate = await requireOrgCapability(ctx, request, 'sso');
  if (!gate.ok) return gate.response;
  const body = await readJsonBody(request);
  const domain = normalizedDomainFrom({
    domain: typeof body?.domain === 'string' ? body.domain : '',
  });
  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  if (!domain || !token) {
    return json({ error: 'domain and token required' }, { status: 400 });
  }
  const verified = await verifyOrgSsoDomain(ctx.db, gate.orgId, domain, token);
  if (!verified) return json({ error: 'verification failed' }, { status: 400 });
  return json({ orgId: gate.orgId, domain, verified: true });
}

export async function handleDeleteOrgSsoDomain(
  ctx: AuthContext,
  request: Request,
  path: string,
): Promise<Response> {
  const gate = await requireOrgCapability(ctx, request, 'sso');
  if (!gate.ok) return gate.response;
  const domain = decodeURIComponent(path.slice('/orgs/sso/domains/'.length));
  if (!domain.trim())
    return json({ error: 'domain required' }, { status: 400 });
  const deleted = await deleteOrgSsoDomain(ctx.db, gate.orgId, domain);
  if (!deleted) return json({ error: 'domain not found' }, { status: 404 });
  return json({ orgId: gate.orgId, deleted: domain.trim().toLowerCase() });
}

export async function handleUpdateOrgSsoPolicy(
  ctx: AuthContext,
  request: Request,
): Promise<Response> {
  const gate = await requireOrgCapability(ctx, request, 'sso');
  if (!gate.ok) return gate.response;
  const body = await readJsonBody(request);
  const ssoRequired = body?.ssoRequired === true;
  const policy = await setOrgSsoRequired(ctx.db, gate.orgId, ssoRequired);
  return json({ orgId: gate.orgId, policy });
}

/** Exact method+path routes (path params handled separately). */
export const AUTH_EXACT_ROUTES: ReadonlyArray<{
  method: string;
  path: string;
  handle: AuthRouteHandler;
}> = [
  { method: 'GET', path: '/health', handle: (_c, _r) => handleHealth() },
  { method: 'GET', path: '/session', handle: (c, r) => handleSession(c, r) },
  { method: 'GET', path: '/me', handle: (c, r) => handleSession(c, r) },
  { method: 'GET', path: '/orgs', handle: (c, r) => handleListOrgs(c, r) },
  { method: 'POST', path: '/orgs', handle: (c, r) => handleCreateOrg(c, r) },
  {
    method: 'POST',
    path: '/orgs/switch',
    handle: (c, r) => handleSwitchOrg(c, r),
  },
  {
    method: 'POST',
    path: '/orgs/join-requests',
    handle: (c, r) => handleRequestJoinOrg(c, r),
  },
  {
    method: 'GET',
    path: '/orgs/domains',
    handle: (c, r) => handleListOrgDomains(c, r),
  },
  {
    method: 'GET',
    path: '/orgs/sso',
    handle: (c, r) => handleListOrgSso(c, r),
  },
  {
    method: 'POST',
    path: '/orgs/sso/connections',
    handle: (c, r) => handleCreateOrgSsoConnection(c, r),
  },
  {
    method: 'POST',
    path: '/orgs/sso/domains',
    handle: (c, r) => handleCreateOrgSsoDomain(c, r),
  },
  {
    method: 'POST',
    path: '/orgs/sso/domains/verify',
    handle: (c, r) => handleVerifyOrgSsoDomain(c, r),
  },
  {
    method: 'PATCH',
    path: '/orgs/sso/policy',
    handle: (c, r) => handleUpdateOrgSsoPolicy(c, r),
  },
  { method: 'POST', path: '/sign-in', handle: (c, r) => handleSignIn(c, r) },
  { method: 'POST', path: '/sign-out', handle: (c, r) => handleSignOut(c, r) },
  { method: 'POST', path: '/sign-up', handle: (c, r) => handleSignUp(c, r) },
  {
    method: 'POST',
    path: '/forgot-password',
    handle: (c, r) => handleForgotPassword(c, r),
  },
  {
    method: 'POST',
    path: '/reset-password',
    handle: (c, r) => handleResetPassword(c, r),
  },
  {
    method: 'GET',
    path: '/verify-email',
    handle: (c, r) => handleVerifyEmail(c, r),
  },
  {
    method: 'POST',
    path: '/send-verification-email',
    handle: (c, r) => handleResendVerificationEmail(c, r),
  },
  {
    method: 'POST',
    path: '/update-profile',
    handle: (c, r) => handleUpdateProfile(c, r),
  },
  {
    method: 'POST',
    path: '/change-password',
    handle: (c, r) => handleChangePassword(c, r),
  },
  {
    method: 'POST',
    path: '/permissions/check',
    handle: (c, r) => handlePermissionsCheck(c, r),
  },
  {
    method: 'POST',
    path: '/impersonation/start',
    handle: (c, r) => handleImpersonationStart(c, r, sessionPayload),
  },
  {
    method: 'POST',
    path: '/impersonation/stop',
    handle: (c, r) => handleImpersonationStop(c, r, sessionPayload),
  },
  { method: 'GET', path: '/roles', handle: (c, r) => handleListRoles(c, r) },
  {
    method: 'GET',
    path: '/permission-catalog',
    handle: (c, r) => handlePermissionCatalog(c, r),
  },
  {
    method: 'GET',
    path: '/permission-groups',
    handle: (c, r) => handleListPermissionGroups(c, r),
  },
  {
    method: 'POST',
    path: '/permission-groups',
    handle: (c, r) => handleCreatePermissionGroup(c, r),
  },
  {
    method: 'GET',
    path: '/permissions/effective',
    handle: (c, r) => handleEffectivePermissions(c, r),
  },
  {
    method: 'GET',
    path: '/orgs/members',
    handle: (c, r) => handleListOrgMembers(c, r),
  },
  {
    method: 'POST',
    path: '/orgs/members/roles',
    handle: (c, r) => handleAssignOrgMemberRole(c, r),
  },
  {
    method: 'POST',
    path: '/orgs/members/remove',
    handle: (c, r) => handleRemoveOrgMember(c, r),
  },
  {
    method: 'POST',
    path: '/orgs/members/invite',
    handle: (c, r) => handleInviteOrgMember(c, r),
  },
  {
    method: 'POST',
    path: '/sign-in/sso',
    handle: (c, r) => handleSignInSso(c, r),
  },
];

export function matchRolePermissionsPath(path: string): boolean {
  return path.startsWith('/roles/') && path.endsWith('/permissions');
}

export function matchRolePath(path: string): boolean {
  if (!path.startsWith('/roles/')) return false;
  const rest = path.slice('/roles/'.length);
  return rest.length > 0 && !rest.includes('/');
}

const RESERVED_ORG_SEGMENTS = new Set([
  'switch',
  'members',
  'invites',
  'join-requests',
  'domains',
  'sso',
]);

export function matchOrgIdPath(path: string): boolean {
  if (!path.startsWith('/orgs/')) return false;
  const rest = path.slice('/orgs/'.length);
  return (
    rest.length > 0 && !rest.includes('/') && !RESERVED_ORG_SEGMENTS.has(rest)
  );
}

/** `/invites/:id` — public invite preview (distinct from `/orgs/invites/:id`). */
export function matchInviteLookupPath(path: string): boolean {
  if (!path.startsWith('/invites/')) return false;
  const rest = path.slice('/invites/'.length);
  return rest.length > 0 && !rest.includes('/');
}

export function matchOrgInvitePath(path: string): boolean {
  if (!path.startsWith('/orgs/invites/')) return false;
  const rest = path.slice('/orgs/invites/'.length);
  return rest.length > 0 && !rest.includes('/');
}

export function matchOrgSsoConnectionPath(path: string): boolean {
  if (!path.startsWith('/orgs/sso/connections/')) return false;
  const rest = path.slice('/orgs/sso/connections/'.length);
  return rest.length > 0 && !rest.includes('/');
}

export function matchOrgSsoDomainPath(path: string): boolean {
  if (!path.startsWith('/orgs/sso/domains/')) return false;
  const rest = path.slice('/orgs/sso/domains/'.length);
  return rest.length > 0 && !rest.includes('/') && rest !== 'verify';
}
