import { describe, expect, test } from 'bun:test';

import {
  createProviders,
  isProductionRuntime,
} from '@agentos/core/builtins/notifications/api/lib/providers/create-providers';

const payload = { to: 'user@example.com', subject: 'Hi', body: 'Hello' };

describe('email/SMS provider fallback', () => {
  test('outside production an unset provider logs and reports ok', async () => {
    const { email, sms } = createProviders({ production: false });
    expect(email.name).toBe('log:email');
    expect(sms.name).toBe('log:sms');
    expect((await email.send(payload)).ok).toBe(true);
    expect((await sms.send({ to: '+15550000000', body: 'x' })).ok).toBe(true);
  });

  test('in production an unset email provider fails the send with the keys to set', async () => {
    const { email } = createProviders({ production: true });
    const result = await email.send(payload);
    expect(result.ok).toBe(false);
    expect(result.provider).toBe('unconfigured:email');
    expect(result.error).toContain('AGENT_OS_EXT_NOTIFICATIONS_EMAIL_PROVIDER');
    expect(result.error).toContain('AGENT_OS_EXT_NOTIFICATIONS_EMAIL_FROM');
  });

  test('in production an explicit log email provider also fails', async () => {
    const { email } = createProviders({
      production: true,
      emailProvider: 'log',
    });
    expect((await email.send(payload)).ok).toBe(false);
  });

  test('in production an unset SMS provider fails the send', async () => {
    const { sms } = createProviders({ production: true });
    const result = await sms.send({ to: '+15550000000', body: 'x' });
    expect(result.ok).toBe(false);
    expect(result.error).toContain('AGENT_OS_EXT_NOTIFICATIONS_SMS_PROVIDER');
  });

  test('in production a configured resend provider is unchanged', async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ id: 'msg_1' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as unknown as typeof fetch;
    const { email } = createProviders({
      production: true,
      emailProvider: 'resend',
      emailApiKey: 're_test',
      emailFrom: 'AgentOS <noreply@example.com>',
      fetchImpl,
    });
    expect(email.name).toBe('resend');
    expect((await email.send(payload)).ok).toBe(true);
  });

  test('isProductionRuntime reads either production marker', () => {
    expect(isProductionRuntime({ NODE_ENV: 'production' })).toBe(true);
    expect(
      isProductionRuntime({ AGENT_OS_GLOBAL_NODE_ENV: 'production' }),
    ).toBe(true);
    expect(isProductionRuntime({ NODE_ENV: 'development' })).toBe(false);
    expect(isProductionRuntime({})).toBe(false);
  });
});
