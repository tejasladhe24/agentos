import { sso, type SSOOptions } from '@better-auth/sso';
import { resolveTenancy, type ResolvedTenancy } from '@agentos/core/config';
import { betterAuth, type Auth, type BetterAuthOptions } from 'better-auth';
import { getMigrations } from 'better-auth/db/migration';
import { Pool } from 'pg';

import {
  AUTH_PORT,
  DEFAULT_DEV_AUTH_SECRET,
  DEMO_ADMIN,
  DEMO_MEMBER,
  SYSTEM_ADMIN_ROLE,
} from './constants';
import { ORG_ROLE_MEMBER, ORG_ROLE_ORG_ADMIN } from './org-roles';
import { assignSystemAdmin, bootstrapSystemAdmins } from './operator-store';
import type { PermissionCacheConfig } from './permission-cache';
import {
  assertProductionAuthSecret,
  buildTrustedOrigins,
  isAuthProduction,
  usesHttpsOrigin,
} from './production';
import {
  buildPasswordResetUrl,
  buildVerificationUrl,
  markEmailVerified,
  renderPasswordResetEmail,
  renderVerificationEmail,
  type SendAuthEmail,
} from './email-verification';
import {
  addOrgMember,
  ensureDemoOrgMembership,
  ensureOrgSchema,
} from './org-store';
import {
  assignSsoPermissionGroups,
  ensurePermissionGroupsSchema,
  parseSsoPermissionGroupIds,
} from './permission-groups-store';
import {
  ensureRbacSchema,
  migrateLegacyRoles,
  seedRolePermissions,
  type AuthDb,
  type AuthDialect,
} from './rbac-store';
import {
  buildSsoPluginOptions,
  readSsoEnv,
  ssoTrustedOrigins,
  type AuthSsoEnv,
} from './sso-config';
import {
  ensureOrgSsoSchema,
  findVerifiedOrgSsoDomain,
  getOrgSsoConnectionByProviderId,
} from './sso-org-store';
import type { OrgJoinHitlClient } from './org-join-hitl';
import { ensureImpersonationSchema } from './impersonation';

type BetterAuthSendResetPassword = NonNullable<
  NonNullable<BetterAuthOptions['emailAndPassword']>['sendResetPassword']
>;

type BetterAuthSendVerificationEmail = NonNullable<
  NonNullable<BetterAuthOptions['emailVerification']>['sendVerificationEmail']
>;

export type CreateAuthOptions = {
  /**
   * Postgres connection URL (`postgres://` / `postgresql://`).
   * Override for `AGENT_OS_EXT_AUTH_DB`.
   */
  databaseUrl?: string;
  baseURL?: string;
  secret?: string;
  /**
   * When set, forces demo seed on/off.
   * When unset, seeds outside production only.
   */
  seedDemoUsers?: boolean;
  /** Optional soft-fail permission cache via cache-store. */
  permissionCache?: PermissionCacheConfig;
  /**
   * Origin of the consumer Shell (for password-reset links).
   * @default http://localhost:5173
   */
  appOrigin?: string;
  /** Override password-reset email sender (tests). Default uses `sendEmail`. */
  sendResetPassword?: BetterAuthSendResetPassword;
  /**
   * Delivers auth emails (verification and password reset). The server wires
   * this to the notifications email provider. Default logs the message (dev).
   */
  sendEmail?: SendAuthEmail;
  /**
   * False when no real email provider is configured (production stand-in).
   * Sign-up, resend, and reset are refused with `EMAIL_DELIVERY_UNAVAILABLE`
   * instead of creating an account that can never verify. Default true.
   */
  emailConfigured?: boolean;
  /** Env bag for production / origin detection (defaults to `Bun.env`). */
  env?: Record<string, string | undefined>;
  /** Override SSO env (tests). Defaults to reading from `env`. */
  ssoEnv?: AuthSsoEnv;
  /** Extra Better Auth SSO plugin options (tests / advanced). */
  ssoOptions?: Partial<SSOOptions>;
  /** Resolved tenancy (tests / server). Defaults to multi saas. */
  tenancy?: ResolvedTenancy;
  /** Prefer this email when bootstrapping the first operator. */
  bootstrapOperatorEmail?: string;
  /** Override HITL client for org-join approvals (tests). */
  orgJoinHitl?: OrgJoinHitlClient;
};

export type AuthContext = {
  auth: Auth;
  dialect: AuthDialect;
  db: AuthDb;
  close: () => Promise<void>;
  permissionCache?: PermissionCacheConfig;
  /** True when a defaultSSO OIDC provider was configured from env/options. */
  ssoConfigured: boolean;
  /** False when no real email provider is configured (see `CreateAuthOptions`). */
  emailConfigured: boolean;
  /** Delivers auth emails (verification, reset, org invitations). */
  sendEmail: SendAuthEmail;
  /** Origin of the consumer Shell, used to build links in auth emails. */
  appOrigin: string;
  /**
   * Offboarding hook after `POST /orgs/members/remove` (tests override).
   * Default purges the user's user-owned secrets in that org (ticket 104).
   */
  onMemberRemoved?: (input: { orgId: string; userId: string }) => Promise<void>;
  /** Resolved tenancy for this deployment. */
  tenancy: ResolvedTenancy;
  /** Override HITL client for org-join approvals (tests). */
  orgJoinHitl?: OrgJoinHitlClient;
};

/** True when the value is a Postgres connection URL. */
export function isPostgresUrl(url: string): boolean {
  return url.startsWith('postgres://') || url.startsWith('postgresql://');
}

async function findUserIdByEmail(
  db: AuthDb,
  email: string,
): Promise<string | null> {
  const result = await db.client.query<{ id: string }>(
    `SELECT id FROM "user" WHERE email = $1 LIMIT 1`,
    [email],
  );
  return result.rows[0]?.id ?? null;
}

async function seedDemoUser(
  auth: Auth,
  db: AuthDb,
  demo: typeof DEMO_ADMIN | typeof DEMO_MEMBER,
): Promise<void> {
  let userId = await findUserIdByEmail(db, demo.email);
  if (!userId) {
    try {
      const created = await auth.api.signUpEmail({
        body: {
          email: demo.email,
          password: demo.password,
          name: demo.name,
        },
      });
      userId = created?.user?.id ?? (await findUserIdByEmail(db, demo.email));
    } catch {
      userId = await findUserIdByEmail(db, demo.email);
    }
  }
  if (userId) {
    // Seed accounts are created through sign-up, so verify them up front.
    await markEmailVerified(db, userId);
    // system_admin is deployment-wide; org_member has membership only.
    if (demo.role === SYSTEM_ADMIN_ROLE) {
      await assignSystemAdmin(db, userId);
    }
    const orgRole =
      demo.role === SYSTEM_ADMIN_ROLE ? ORG_ROLE_ORG_ADMIN : ORG_ROLE_MEMBER;
    await ensureDemoOrgMembership(db, userId, undefined, orgRole);
  }
}

/**
 * Build Better Auth + RBAC/org store on Postgres.
 * Includes Better Auth SSO plugin (OIDC/SAML); email/password remains enabled.
 */
export async function createAuth(
  options: CreateAuthOptions = {},
): Promise<AuthContext> {
  const env = options.env ?? Bun.env;
  const production = isAuthProduction(env);
  const resolvedSecret =
    options.secret ?? (production ? undefined : DEFAULT_DEV_AUTH_SECRET);
  assertProductionAuthSecret(resolvedSecret, env);
  if (!resolvedSecret) {
    throw new Error('AGENT_OS_EXT_AUTH_SECRET is required');
  }

  const databaseUrl = (options.databaseUrl ?? env.AGENT_OS_EXT_AUTH_DB)?.trim();
  if (!databaseUrl || !isPostgresUrl(databaseUrl)) {
    throw new Error(
      'AGENT_OS_EXT_AUTH_DB must be a postgres:// or postgresql:// URL',
    );
  }

  const pool = new Pool({ connectionString: databaseUrl, max: 4 });
  const db: AuthDb = { dialect: 'postgres', client: pool };
  const dialect: AuthDialect = 'postgres';
  const close = async () => {
    await pool.end();
  };

  const baseURL = options.baseURL ?? `http://127.0.0.1:${AUTH_PORT}`;
  const appOrigin =
    options.appOrigin ??
    env.AGENT_OS_GLOBAL_APP_ORIGIN ??
    'http://localhost:5173';
  const useHttps = usesHttpsOrigin(appOrigin, baseURL);
  const shouldSeed = options.seedDemoUsers ?? !production;

  const ssoEnv = options.ssoEnv ?? readSsoEnv(env);
  const ssoPluginOptions = buildSsoPluginOptions(ssoEnv, {
    provisionUser: async ({ user }) => {
      // IdP claims map to fixed roles (ticket 155); portfolio access → groups (157).
      const domain = user.email.split('@')[1]?.toLowerCase() ?? '';
      const mapped = domain ? await findVerifiedOrgSsoDomain(db, domain) : null;
      if (mapped) {
        const connection = mapped.providerId
          ? await getOrgSsoConnectionByProviderId(db, mapped.providerId)
          : null;
        await addOrgMember(
          db,
          mapped.orgId,
          user.id,
          connection?.defaultRole ?? ORG_ROLE_MEMBER,
        );
        // Optional IdP → permission group ids via roleMappingJson
        // `{ "permissionGroupIds": ["pg_…"] }` (ticket 157).
        const groupIds = parseSsoPermissionGroupIds(
          connection?.roleMappingJson,
        );
        if (groupIds.length > 0) {
          await assignSsoPermissionGroups(db, mapped.orgId, user.id, groupIds);
        }
      } else {
        await ensureDemoOrgMembership(db, user.id, undefined, ORG_ROLE_MEMBER);
      }
    },
    ...options.ssoOptions,
  });
  const ssoConfigured = (ssoPluginOptions.defaultSSO?.length ?? 0) > 0;

  const sendEmail: SendAuthEmail =
    options.sendEmail ??
    (async (message) => {
      console.info(
        `[auth] Email to ${message.to} (${message.subject}):\n${message.body}`,
      );
    });

  // Same sender as verification, so reset links go through the platform email
  // provider too (they only used to be logged).
  const sendResetPassword: BetterAuthSendResetPassword = async (
    data,
    request,
  ) => {
    if (options.sendResetPassword) {
      await options.sendResetPassword(data, request);
      return;
    }
    const url = buildPasswordResetUrl(appOrigin, data.token);
    await sendEmail(renderPasswordResetEmail({ to: data.user.email, url }));
  };

  /**
   * True while demo users are created. They sign up through the normal API, so
   * without this each boot would mail a verification link to the demo
   * addresses (real mail when a provider is configured).
   */
  let seeding = false;

  const sendVerificationEmail: BetterAuthSendVerificationEmail = async ({
    user,
    token,
  }) => {
    if (seeding) return;
    const url = buildVerificationUrl(appOrigin, token);
    await sendEmail(renderVerificationEmail({ to: user.email, url }));
  };

  const trustedOrigins = [
    ...buildTrustedOrigins(baseURL, appOrigin, production),
    ...ssoTrustedOrigins(ssoEnv),
  ];

  const betterAuthOptions: BetterAuthOptions = {
    database: pool,
    baseURL,
    /**
     * Gateway proxies `/api/ext/auth/*` → Bun paths at `/`. Use `/` so SSO
     * callbacks (`/sso/callback/:id`) match without an `/api/auth` prefix.
     */
    basePath: '/',
    secret: resolvedSecret,
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      sendResetPassword,
    },
    emailVerification: {
      sendOnSignUp: true,
      // Clicking the link signs the browser in (see handleVerifyEmail).
      autoSignInAfterVerification: true,
      sendVerificationEmail,
    },
    trustedOrigins: [...new Set(trustedOrigins)],
    advanced: {
      useSecureCookies: useHttps,
      defaultCookieAttributes: {
        sameSite: 'lax' as const,
        secure: useHttps,
        httpOnly: true,
        path: '/',
      },
    },
    plugins: [sso(ssoPluginOptions)],
  };

  const { runMigrations } = await getMigrations(betterAuthOptions);
  await runMigrations();

  await ensureRbacSchema(db);
  await ensureOrgSchema(db);
  await ensureOrgSsoSchema(db);
  await ensurePermissionGroupsSchema(db);
  await ensureImpersonationSchema(db);
  await migrateLegacyRoles(db);
  await seedRolePermissions(db);

  const tenancy = options.tenancy ?? resolveTenancy(undefined);
  const bootstrapEmail =
    options.bootstrapOperatorEmail ??
    env.AGENT_OS_EXT_AUTH_BOOTSTRAP_OPERATOR_EMAIL;

  const auth = betterAuth(betterAuthOptions) as Auth;

  if (shouldSeed) {
    seeding = true;
    try {
      await seedDemoUser(auth, db, DEMO_ADMIN);
      await seedDemoUser(auth, db, DEMO_MEMBER);
    } finally {
      seeding = false;
    }
  }

  await bootstrapSystemAdmins(db, {
    bootstrapEmail: bootstrapEmail?.trim() || undefined,
  });

  return {
    auth,
    dialect,
    db,
    close,
    permissionCache: options.permissionCache,
    ssoConfigured,
    emailConfigured: options.emailConfigured ?? true,
    sendEmail,
    appOrigin,
    tenancy,
    ...(options.orgJoinHitl ? { orgJoinHitl: options.orgJoinHitl } : {}),
  };
}
