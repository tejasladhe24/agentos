/** Same-origin gateway path for the auth builtin. */
export const AUTH_API_BASE = '/api/ext/auth';

export type AuthOrgMembership = {
  id: string;
  name: string;
  role: string;
};

export type AuthSessionActor = {
  id: string;
  email: string;
  name: string;
};

export type AuthSessionView = {
  user: { id: string; email: string; name: string } | null;
  roles: string[];
  orgId?: string | null;
  orgs?: AuthOrgMembership[];
  /** True while the cookie is an impersonation session (ticket 160). */
  impersonating?: boolean;
  actorUserId?: string | null;
  actor?: AuthSessionActor | null;
};

export type AuthSessionOk = {
  user: { id: string; email: string; name: string };
  roles: string[];
  orgId: string | null;
  orgs: AuthOrgMembership[];
  impersonating: boolean;
  actorUserId: string | null;
  actor: AuthSessionActor | null;
};

/** Sign-in refused because the account has not confirmed its email yet. */
export class EmailNotVerifiedError extends Error {
  readonly email: string;

  constructor(email: string) {
    super('Verify your email address to sign in.');
    this.name = 'EmailNotVerifiedError';
    this.email = email;
  }
}

export type SignUpResult =
  | { verificationRequired: true; email: string }
  | { verificationRequired: false; session: AuthSessionOk };

async function parseErrorBody(
  res: Response,
): Promise<{ message: string; code?: string }> {
  try {
    const body = (await res.json()) as {
      error?: string;
      message?: string;
      code?: string;
    };
    return {
      message: body.error || body.message || `Request failed (${res.status})`,
      code: body.code,
    };
  } catch {
    return { message: `Request failed (${res.status})` };
  }
}

async function parseError(res: Response): Promise<string> {
  return (await parseErrorBody(res)).message;
}

/** GET /session — null when unauthenticated. */
export async function fetchAuthSession(): Promise<AuthSessionOk | null> {
  const res = await fetch(`${AUTH_API_BASE}/session`, {
    credentials: 'include',
  });
  if (res.status === 401) return null;
  if (!res.ok) {
    throw new Error(await parseError(res));
  }
  const data = (await res.json()) as AuthSessionView;
  if (!data.user) return null;
  return sessionFromView(data);
}

export async function signInWithEmail(
  email: string,
  password: string,
): Promise<AuthSessionOk> {
  const res = await fetch(`${AUTH_API_BASE}/sign-in`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const { message, code } = await parseErrorBody(res);
    if (code === 'EMAIL_NOT_VERIFIED') throw new EmailNotVerifiedError(email);
    throw new Error(message);
  }
  const data = (await res.json()) as AuthSessionView;
  if (!data.user) throw new Error('Sign-in succeeded but no user');
  return sessionFromView(data);
}

export async function signUpWithEmail(input: {
  email: string;
  password: string;
  name?: string;
}): Promise<SignUpResult> {
  const res = await fetch(`${AUTH_API_BASE}/sign-up`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await parseError(res));
  const data = (await res.json()) as AuthSessionView & {
    verificationRequired?: boolean;
  };
  if (data.verificationRequired) {
    return { verificationRequired: true, email: input.email };
  }
  if (!data.user) throw new Error('Sign-up succeeded but no user');
  return {
    verificationRequired: false,
    session: sessionFromView(data),
  };
}

/** What an invite link is for: the org and the address it was sent to. */
export type InvitePreview = {
  email: string;
  orgName: string;
  role: string;
};

/** GET /invites/:id (public) — null when the invite is unknown or used up. */
export async function fetchInvitePreview(
  inviteId: string,
): Promise<InvitePreview | null> {
  const res = await fetch(
    `${AUTH_API_BASE}/invites/${encodeURIComponent(inviteId)}`,
    { credentials: 'include' },
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(await parseError(res));
  return (await res.json()) as InvitePreview;
}

/** Email the verification link again. Resolves the same for known and unknown addresses. */
export async function resendVerificationEmail(email: string): Promise<void> {
  const res = await fetch(`${AUTH_API_BASE}/send-verification-email`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) throw new Error(await parseError(res));
}

function sessionFromView(data: AuthSessionView): AuthSessionOk {
  if (!data.user) throw new Error('Expected authenticated session');
  return {
    user: data.user,
    roles: data.roles ?? [],
    orgId: data.orgId ?? null,
    orgs: data.orgs ?? [],
    impersonating: data.impersonating === true,
    actorUserId: data.actorUserId ?? null,
    actor: data.actor ?? null,
  };
}

/** POST /impersonation/start — act as target user (ticket 160). */
export async function startImpersonation(
  userId: string,
): Promise<AuthSessionOk> {
  const res = await fetch(`${AUTH_API_BASE}/impersonation/start`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ userId }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return sessionFromView((await res.json()) as AuthSessionView);
}

/** POST /impersonation/stop — restore the real admin session (ticket 160). */
export async function stopImpersonation(): Promise<AuthSessionOk> {
  const res = await fetch(`${AUTH_API_BASE}/impersonation/stop`, {
    method: 'POST',
    credentials: 'include',
  });
  if (!res.ok) throw new Error(await parseError(res));
  return sessionFromView((await res.json()) as AuthSessionView);
}

/** POST /orgs — create org; creator becomes org_admin and active org switches. */
export async function createOrganization(name: string): Promise<AuthSessionOk> {
  const res = await fetch(`${AUTH_API_BASE}/orgs`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return sessionFromView((await res.json()) as AuthSessionView);
}

/** POST /orgs/switch — set active org (must be a member). */
export async function switchOrganization(
  orgId: string,
): Promise<AuthSessionOk> {
  const res = await fetch(`${AUTH_API_BASE}/orgs/switch`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ orgId }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return sessionFromView((await res.json()) as AuthSessionView);
}

export async function requestPasswordReset(email: string): Promise<void> {
  const redirectTo = `${window.location.origin}/reset-password`;
  const res = await fetch(`${AUTH_API_BASE}/forgot-password`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, redirectTo }),
  });
  if (!res.ok) throw new Error(await parseError(res));
}

export async function resetPasswordWithToken(
  token: string,
  newPassword: string,
): Promise<void> {
  const res = await fetch(`${AUTH_API_BASE}/reset-password`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token, newPassword }),
  });
  if (!res.ok) throw new Error(await parseError(res));
}

export async function signOutSession(): Promise<void> {
  await fetch(`${AUTH_API_BASE}/sign-out`, {
    method: 'POST',
    credentials: 'include',
  });
}
