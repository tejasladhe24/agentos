import { afterAll, describe, expect, test } from 'bun:test';

import type { Approval } from '@agentos/core/api/hitl';
import { DEMO_ADMIN } from '@agentos/core/builtins/auth/api/lib/constants';
import { createAuth } from '@agentos/core/builtins/auth/api/lib/create-auth';
import {
  defaultOrgNameFor,
  isGenericEmailDomain,
} from '@agentos/core/builtins/auth/api/lib/default-org';
import type { AuthEmailMessage } from '@agentos/core/builtins/auth/api/lib/email-verification';
import { handleAuthRequest } from '@agentos/core/builtins/auth/api/lib/handle-request';
import { cookieHeaderFrom } from '@agentos/core/builtins/auth/api/lib/http';
import {
  applyOrgJoinApproval,
  type OrgJoinHitlClient,
} from '@agentos/core/builtins/auth/api/lib/org-join-hitl';
import { removeOrgMember } from '@agentos/core/builtins/auth/api/lib/org-store';
import {
  createTestDatabase,
  type TestDatabase,
} from '@agentos/core/builtins/db-store/tests/pg-test-db';

function memoryOrgJoinHitl(): OrgJoinHitlClient {
  const store = new Map<string, Approval>();
  return {
    async createApproval(input) {
      const approval: Approval = {
        id: crypto.randomUUID(),
        title: input.title,
        ...(input.body !== undefined ? { body: input.body } : {}),
        ...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      store.set(approval.id, approval);
      return approval;
    },
    async listApprovals(status) {
      const all = [...store.values()];
      return status ? all.filter((a) => a.status === status) : all;
    },
    async getApproval(id) {
      const approval = store.get(id);
      if (!approval) throw new Error(`approval ${id} not found`);
      return approval;
    },
    async publishRequested() {
      // no-op in tests
    },
  };
}

describe('isGenericEmailDomain', () => {
  test.each([
    'gmail.com',
    'GMAIL.COM',
    'outlook.com',
    'hotmail.com',
    'hotmail.co.uk',
    'outlook.in',
    'yahoo.com',
    'yahoo.co.in',
    'yahoo.com.br',
    'icloud.com',
    'proton.me',
  ])('%s is a mailbox provider', (domain) => {
    expect(isGenericEmailDomain(domain)).toBe(true);
  });

  test.each([
    'example.com',
    'acme.co.uk',
    'yahoo-labs.com',
    'gmail.example.com',
  ])('%s is a company domain', (domain) => {
    expect(isGenericEmailDomain(domain)).toBe(false);
  });
});

describe('defaultOrgNameFor', () => {
  test('mailbox provider → "<First name>\'s Org"', () => {
    expect(
      defaultOrgNameFor({ name: 'Tejas Sharma', email: 'tejas@gmail.com' }),
    ).toBe("Tejas's Org");
    expect(
      defaultOrgNameFor({ name: 'jane doe', email: 'jd@outlook.com' }),
    ).toBe("Jane's Org");
    expect(defaultOrgNameFor({ name: 'Sam', email: 'sam@hotmail.co.uk' })).toBe(
      "Sam's Org",
    );
  });

  test('keeps a hyphenated first name', () => {
    expect(
      defaultOrgNameFor({ name: 'Mary-Jane Watson', email: 'mj@gmail.com' }),
    ).toBe("Mary-Jane's Org");
  });

  test('uses the email local part when the name is the sign-up fallback', () => {
    expect(
      defaultOrgNameFor({ name: 'jane.doe', email: 'jane.doe@gmail.com' }),
    ).toBe("Jane's Org");
    expect(
      defaultOrgNameFor({ name: 'jane_doe99', email: 'jane_doe99@gmail.com' }),
    ).toBe("Jane's Org");
    expect(defaultOrgNameFor({ name: '', email: 'bob42@gmail.com' })).toBe(
      "Bob's Org",
    );
  });

  test('falls back to "My Org" when nothing usable is left', () => {
    expect(defaultOrgNameFor({ name: '', email: '123@gmail.com' })).toBe(
      'My Org',
    );
  });

  test('company domain → company name', () => {
    expect(defaultOrgNameFor({ name: 'Sam', email: 'sam@example.com' })).toBe(
      'Example',
    );
    expect(defaultOrgNameFor({ name: 'Sam', email: 'sam@EXAMPLE.com' })).toBe(
      'Example',
    );
  });

  test('company domain: subdomains, country suffixes, hyphens', () => {
    expect(defaultOrgNameFor({ name: 'Sam', email: 'sam@eng.acme.com' })).toBe(
      'Acme',
    );
    expect(defaultOrgNameFor({ name: 'Sam', email: 'sam@acme.co.uk' })).toBe(
      'Acme',
    );
    expect(defaultOrgNameFor({ name: 'Sam', email: 'sam@my-company.io' })).toBe(
      'My Company',
    );
  });
});

describe('cookieHeaderFrom', () => {
  function responseWith(...setCookies: string[]): Response {
    const headers = new Headers();
    for (const c of setCookies) headers.append('set-cookie', c);
    return new Response(null, { headers });
  }

  test('a new session cookie replaces the ones Better Auth cleared first', () => {
    const res = responseWith(
      'better-auth.session_token=; Max-Age=0; Path=/; HttpOnly',
      'better-auth.session_data=; Max-Age=0; Path=/; HttpOnly',
      'better-auth.session_token=abc.def%3D; Max-Age=604800; Path=/; HttpOnly',
    );
    expect(cookieHeaderFrom(res)).toBe('better-auth.session_token=abc.def%3D');
  });

  test('a cleared cookie with no replacement is dropped', () => {
    const res = responseWith('better-auth.session_token=; Max-Age=0; Path=/');
    expect(cookieHeaderFrom(res)).toBe('');
  });

  test('keeps unrelated cookies and the latest value of a repeated one', () => {
    const res = responseWith('a=1; Path=/', 'b=2; Path=/', 'a=3; Path=/');
    expect(cookieHeaderFrom(res)).toBe('a=3; b=2');
  });
});

type TestAuth = Awaited<ReturnType<typeof createAuth>>;
type SessionBody = {
  user: { id: string; email: string };
  orgId: string | null;
  orgs: Array<{ id: string; name: string; role: string }>;
};

describe('org on sign-up (ticket 150)', () => {
  let testDb: TestDatabase;
  let ctx: TestAuth;
  const sent: AuthEmailMessage[] = [];
  let failInviteMail = false;

  async function post(path: string, body: unknown, cookie?: string) {
    return handleAuthRequest(
      ctx,
      new Request(`http://127.0.0.1:6110${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(cookie ? { cookie } : {}),
        },
        body: JSON.stringify(body),
      }),
    );
  }

  async function sessionOf(cookie: string): Promise<SessionBody> {
    const res = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/session', { headers: { cookie } }),
    );
    expect(res.status).toBe(200);
    return (await res.json()) as SessionBody;
  }

  /** Sign up, follow the emailed verification link, return the session cookie. */
  async function signUpAndVerify(input: {
    email: string;
    name: string;
  }): Promise<string> {
    const signUp = await post('/sign-up', {
      ...input,
      password: 'password123',
    });
    expect(signUp.status).toBe(200);
    const mail = [...sent]
      .reverse()
      .find((m) => m.to === input.email && /verify/i.test(m.subject));
    const link = mail?.body.match(/https?:\/\/\S+/)?.[0];
    expect(link).toBeTruthy();
    const verify = await handleAuthRequest(
      ctx,
      new Request(`http://127.0.0.1:6110/verify-email${new URL(link!).search}`),
    );
    expect(verify.status).toBe(302);
    return cookieHeaderFrom(verify);
  }

  async function signIn(email: string): Promise<Response> {
    return post('/sign-in', { email, password: 'password123' });
  }

  async function adminCookie(): Promise<string> {
    const res = await post('/sign-in', {
      email: DEMO_ADMIN.email,
      password: DEMO_ADMIN.password,
    });
    expect(res.status).toBe(200);
    return cookieHeaderFrom(res);
  }

  test('boots', async () => {
    testDb = await createTestDatabase('default_org');
    ctx = await createAuth({
      databaseUrl: testDb.url,
      baseURL: 'http://127.0.0.1:6110',
      appOrigin: 'http://localhost:5173',
      secret: 'test-secret-at-least-32-characters-long!!',
      orgJoinHitl: memoryOrgJoinHitl(),
      sendEmail: async (message) => {
        if (failInviteMail && /invited you/.test(message.subject)) {
          throw new Error('provider down');
        }
        sent.push(message);
      },
    });
  });

  test('generic address: org_admin of "<First name>\'s Org", set active', async () => {
    const cookie = await signUpAndVerify({
      email: 'jane.doe@gmail.com',
      name: 'Jane Doe',
    });
    const session = await sessionOf(cookie);
    expect(session.orgs).toHaveLength(1);
    expect(session.orgs[0]).toMatchObject({
      name: "Jane's Org",
      role: 'org_admin',
    });
    expect(session.orgId).toBe(session.orgs[0]!.id);
  });

  test('a browser holding a dead session cookie still gets its org on verify', async () => {
    // A cookie that is validly signed but whose session row is gone (expired,
    // revoked, or left over from another database) rides along on the click.
    const old = await signUpAndVerify({
      email: 'stale.cookie@gmail.com',
      name: 'Stale',
    });
    await ctx.db.client.query(
      `DELETE FROM session WHERE "userId" = (SELECT id FROM "user" WHERE email = $1)`,
      ['stale.cookie@gmail.com'],
    );

    const email = 'fresh.after.stale@gmail.com';
    const signUp = await post('/sign-up', {
      email,
      name: 'Fresh',
      password: 'password123',
    });
    expect(signUp.status).toBe(200);
    const link = [...sent]
      .reverse()
      .find((m) => m.to === email && /verify/i.test(m.subject))
      ?.body.match(/https?:\/\/\S+/)?.[0];
    const verify = await handleAuthRequest(
      ctx,
      new Request(
        `http://127.0.0.1:6110/verify-email${new URL(link!).search}`,
        {
          headers: { cookie: old },
        },
      ),
    );
    expect(verify.status).toBe(302);

    const session = await sessionOf(cookieHeaderFrom(verify));
    expect(session.user.email).toBe(email);
    expect(session.orgs).toHaveLength(1);
    expect(session.orgs[0]).toMatchObject({
      name: "Fresh's Org",
      role: 'org_admin',
    });
  });

  test('company domain: org_admin of an org named after the domain', async () => {
    const cookie = await signUpAndVerify({
      email: 'sam@example.com',
      name: 'Sam Lee',
    });
    const session = await sessionOf(cookie);
    expect(session.orgs).toHaveLength(1);
    expect(session.orgs[0]).toMatchObject({
      name: 'Example',
      role: 'org_admin',
    });
    expect(session.orgId).toBe(session.orgs[0]!.id);
  });

  test('the new org_admin can manage their own org (invite permission)', async () => {
    const cookie = await signIn('sam@example.com').then(cookieHeaderFrom);
    const res = await post(
      '/orgs/members/invite',
      { email: 'teammate@example.com', role: 'org_member' },
      cookie,
    );
    expect(res.status).toBe(200);
  });

  test('invite: emails a register link, previews it, and the invitee joins only that org', async () => {
    const admin = await adminCookie();
    const adminSession = await sessionOf(admin);
    const adminOrg = adminSession.orgs.find(
      (o) => o.id === adminSession.orgId,
    )!;

    const invitee = 'newhire@gmail.com';
    const inviteRes = await post(
      '/orgs/members/invite',
      { email: invitee, role: 'org_member' },
      admin,
    );
    expect(inviteRes.status).toBe(200);
    const inviteBody = (await inviteRes.json()) as {
      emailSent: boolean;
      invite: { id: string };
    };
    expect(inviteBody.emailSent).toBe(true);

    const mail = sent.find(
      (m) => m.to === invitee && /invited you/.test(m.subject),
    );
    expect(mail).toBeTruthy();
    expect(mail!.subject).toContain(adminOrg.name);
    expect(mail!.body).toContain(
      `http://localhost:5173/register?invite=${inviteBody.invite.id}`,
    );

    // Public preview (no cookie) drives the register page.
    const preview = await handleAuthRequest(
      ctx,
      new Request(`http://127.0.0.1:6110/invites/${inviteBody.invite.id}`),
    );
    expect(preview.status).toBe(200);
    expect(await preview.json()).toEqual({
      email: invitee,
      role: 'org_member',
      orgName: adminOrg.name,
    });

    const cookie = await signUpAndVerify({ email: invitee, name: 'New Hire' });
    const session = await sessionOf(cookie);
    expect(session.orgs).toEqual([
      { id: adminOrg.id, name: adminOrg.name, role: 'org_member' },
    ]);
    expect(session.orgId).toBe(adminOrg.id);

    // Accepted: the link no longer previews.
    const after = await handleAuthRequest(
      ctx,
      new Request(`http://127.0.0.1:6110/invites/${inviteBody.invite.id}`),
    );
    expect(after.status).toBe(404);
  });

  test('unknown invite id → 404', async () => {
    const res = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/invites/does-not-exist'),
    );
    expect(res.status).toBe(404);
  });

  test('invite email failure keeps the invite and reports emailSent: false', async () => {
    const admin = await adminCookie();
    failInviteMail = true;
    try {
      const res = await post(
        '/orgs/members/invite',
        { email: 'nomail@gmail.com', role: 'org_member' },
        admin,
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        emailSent: boolean;
        invites: Array<{ email: string }>;
      };
      expect(body.emailSent).toBe(false);
      expect(body.invites.some((i) => i.email === 'nomail@gmail.com')).toBe(
        true,
      );
    } finally {
      failInviteMail = false;
    }
  });

  test('sign-in heals a mailbox-provider account with no org', async () => {
    const cookie = await signUpAndVerify({
      email: 'orphan@gmail.com',
      name: 'Orphan',
    });
    const first = await sessionOf(cookie);
    expect(first.orgs).toHaveLength(1);

    // Simulate an account from before default orgs existed.
    await removeOrgMember(ctx.db, first.orgs[0]!.id, first.user.id);
    expect((await sessionOf(cookie)).orgs).toHaveLength(0);

    const healed = await signIn('orphan@gmail.com');
    expect(healed.status).toBe(200);
    const healedBody = (await healed.json()) as SessionBody;
    expect(healedBody.orgs).toHaveLength(1);
    expect(healedBody.orgs[0]).toMatchObject({
      name: "Orphan's Org",
      role: 'org_admin',
    });
    expect(healedBody.orgId).toBe(healedBody.orgs[0]!.id);

    // A second sign-in must not create another org.
    const again = (await (
      await signIn('orphan@gmail.com')
    ).json()) as SessionBody;
    expect(again.orgs).toEqual(healedBody.orgs);
  });

  test('company domain: second user gets join candidate, not a new org', async () => {
    const firstCookie = await signUpAndVerify({
      email: 'founder@contoso.io',
      name: 'Founder',
    });
    const first = await sessionOf(firstCookie);
    expect(first.orgs).toHaveLength(1);
    expect(first.orgs[0]).toMatchObject({
      name: 'Contoso',
      role: 'org_admin',
    });

    const secondCookie = await signUpAndVerify({
      email: 'hire@contoso.io',
      name: 'Hire',
    });
    const second = await sessionOf(secondCookie);
    expect(second.orgs).toHaveLength(0);
    expect(second.orgId).toBeNull();
    const sessionRes = await handleAuthRequest(
      ctx,
      new Request('http://127.0.0.1:6110/session', {
        headers: { cookie: secondCookie },
      }),
    );
    const payload = (await sessionRes.json()) as {
      orgs: unknown[];
      joinCandidate: { orgId: string; orgName: string; domain: string } | null;
    };
    expect(payload.orgs).toHaveLength(0);
    expect(payload.joinCandidate).toEqual({
      orgId: first.orgs[0]!.id,
      orgName: 'Contoso',
      domain: 'contoso.io',
    });

    const requestRes = await post(
      '/orgs/join-requests',
      { orgId: first.orgs[0]!.id },
      secondCookie,
    );
    expect(requestRes.status).toBe(200);
    const requestBody = (await requestRes.json()) as {
      request: { id: string; status: string };
      pendingJoinRequest: { id: string; orgName: string } | null;
    };
    expect(requestBody.request.status).toBe('pending');
    expect(requestBody.pendingJoinRequest).toMatchObject({
      id: requestBody.request.id,
      orgName: 'Contoso',
    });

    // Org admin resolves via HITL Approvals; auth applies the side effect.
    const pending = await ctx.orgJoinHitl!.getApproval(requestBody.request.id);
    const outcome = await applyOrgJoinApproval(ctx, {
      ...pending,
      status: 'approved',
      resolvedAt: new Date().toISOString(),
    });
    expect(outcome).toBe('added');

    const afterSignIn = (await (
      await signIn('hire@contoso.io')
    ).json()) as SessionBody;
    expect(afterSignIn.orgs).toEqual([
      {
        id: first.orgs[0]!.id,
        name: 'Contoso',
        role: 'org_member',
      },
    ]);
  });

  test('concurrent sign-ins create a single default org', async () => {
    const cookie = await signUpAndVerify({
      email: 'racer@gmail.com',
      name: 'Racer',
    });
    const first = await sessionOf(cookie);
    await removeOrgMember(ctx.db, first.orgs[0]!.id, first.user.id);

    const results = await Promise.all([
      signIn('racer@gmail.com'),
      signIn('racer@gmail.com'),
      signIn('racer@gmail.com'),
    ]);
    const bodies = (await Promise.all(
      results.map((r) => r.json()),
    )) as SessionBody[];
    for (const b of bodies) expect(b.orgs).toHaveLength(1);
    expect(new Set(bodies.map((b) => b.orgId)).size).toBe(1);
  });

  afterAll(async () => {
    await ctx?.close();
    await testDb?.drop();
  });
});
