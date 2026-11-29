/** Default upstream port — must match `meta.json`. */
export const AUTH_PORT = 6110;

/** Local/dev-only Better Auth secret — never use in production. */
export const DEFAULT_DEV_AUTH_SECRET = 'agentos-dev-auth-secret-min-32-chars!!';

/**
 * Demo system admin for local seed (ticket 155).
 * Global role `system_admin`; org membership `org_admin`.
 */
export const DEMO_ADMIN = {
  email: 'admin@example.com',
  password: 'password123',
  name: 'Admin',
  role: 'system_admin',
} as const;

/**
 * Demo org member for local seed (ticket 155).
 * No global role; org membership `org_member`.
 * Email kept as viewer@… for existing local docs/habits.
 */
export const DEMO_MEMBER = {
  email: 'viewer@example.com',
  password: 'password123',
  name: 'Viewer',
  role: 'org_member',
} as const;

/** @deprecated Use DEMO_MEMBER (ticket 155). */
export const DEMO_VIEWER = DEMO_MEMBER;

/** Deployment-wide system admin role (stored in `user_roles`, not org_members). */
export const SYSTEM_ADMIN_ROLE = 'system_admin';

/**
 * @deprecated Use SYSTEM_ADMIN_ROLE (ticket 155). Same value during transition.
 */
export const OPERATOR_ROLE = SYSTEM_ADMIN_ROLE;

/** Canonical org admin membership role. */
export const ORG_ROLE_ORG_ADMIN = 'org_admin';

/** Default invite / join-approve membership role (ticket 155). */
export const ORG_ROLE_MEMBER = 'org_member';

/** Wildcard permission granted to admin roles. */
export const PERMISSION_ALL = '*';

/** Sample permission granted only to admin (member lacks it). */
export const PERMISSION_ADMIN_ONLY = 'auth.admin';

/** Permission required to manage org member roles and role→permission maps. */
export const PERMISSION_ROLES_MANAGE = 'auth.roles.manage';

/** Read org vault secrets (builtin secrets). Admin covered by `*`. */
export const PERMISSION_SECRETS_READ = 'secrets.read';

/** Put/delete org vault secrets (builtin secrets). Admin covered by `*`. */
export const PERMISSION_SECRETS_WRITE = 'secrets.write';

/** List/get org files blobs (builtin files). Admin covered by `*`. */
export const PERMISSION_FILES_READ = 'files.read';

/** Put/delete/move org files blobs (builtin files). Admin covered by `*`. */
export const PERMISSION_FILES_WRITE = 'files.write';

/** Read Activity / audit entries (builtin audit). Admin covered by `*`. */
export const PERMISSION_AUDIT_READ = 'audit.read';

/** Read inbound email + delivery history (Email manager). Admin covered by `*`. */
export const PERMISSION_EMAIL_READ = 'email.read';

/** Compose/send email (notifications) + provision inbound addresses. */
export const PERMISSION_EMAIL_SEND = 'email.send';

/** Configure tenant BYOK integrations (email, SMS, storage, AI). Admin. */
export const PERMISSION_INTEGRATIONS_MANAGE = 'integrations.manage';

/** Run AI generate/chat/embed/image (builtin ai). Seeded on org_member. */
export const PERMISSION_AI_USE = 'ai.use';

/**
 * Fixed membership / system roles only (ticket 155 / epic 154).
 * Portfolio access (`reviewer`, `sales`, …) moves to permission groups (157).
 * Public-link claim `external_viewer` is not a membership role — see
 * `PUBLIC_TOKEN_ROLE` / `PUBLIC_PURPOSE_DEFAULT_ROLE`.
 */
export const PLATFORM_ROLES = [
  'system_admin',
  'org_admin',
  'org_member',
] as const;

export type PlatformRole = (typeof PLATFORM_ROLES)[number];

/** Org membership roles assignable via Members UI / invite APIs. */
export const ORG_MEMBERSHIP_ROLES = ['org_admin', 'org_member'] as const;

export type OrgMembershipRole = (typeof ORG_MEMBERSHIP_ROLES)[number];

/** Limited public-link token claim (not an org membership role). */
export const PUBLIC_TOKEN_ROLE = 'external_viewer';

/**
 * Default public-link `purpose` → limited role (ticket 72 + 75).
 * Used when a signed token omits an explicit `role`.
 */
export const PUBLIC_PURPOSE_DEFAULT_ROLE: Record<string, string> = {
  portal: PUBLIC_TOKEN_ROLE,
  'trust-center': PUBLIC_TOKEN_ROLE,
  'client-link': PUBLIC_TOKEN_ROLE,
};
