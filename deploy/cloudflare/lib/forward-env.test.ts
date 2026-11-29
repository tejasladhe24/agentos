import { describe, expect, test } from 'bun:test';

import { collectContainerEnv } from './forward-env';

describe('collectContainerEnv', () => {
  test('applies production defaults and skips empty values', () => {
    const env = collectContainerEnv({
      AGENT_OS_GLOBAL_APP_ORIGIN: 'https://app.example.com',
      AGENT_OS_EXT_AUTH_SECRET: 'x'.repeat(32),
      AGENT_OS_EXT_AUTH_DB: '',
      AGENT_OS_EXT_FILES_S3_BUCKET: 'agentos-files',
    });

    expect(env.PORT).toBe('8080');
    expect(env.NODE_ENV).toBe('production');
    expect(env.AGENT_OS_GLOBAL_NODE_ENV).toBe('production');
    expect(env.AGENT_OS_GLOBAL_APP_ORIGIN).toBe('https://app.example.com');
    expect(env.AGENT_OS_EXT_AUTH_SECRET).toBe('x'.repeat(32));
    expect(env.AGENT_OS_EXT_FILES_S3_BUCKET).toBe('agentos-files');
    expect(env).not.toHaveProperty('AGENT_OS_EXT_AUTH_DB');
  });

  test('forwards outbound email and SMS provider keys to the container', () => {
    const env = collectContainerEnv({
      AGENT_OS_EXT_NOTIFICATIONS_EMAIL_PROVIDER: 'resend',
      AGENT_OS_EXT_NOTIFICATIONS_EMAIL_API_KEY: 're_secret',
      AGENT_OS_EXT_NOTIFICATIONS_EMAIL_FROM: 'AgentOS <noreply@example.com>',
      AGENT_OS_EXT_NOTIFICATIONS_EMAIL_ACCOUNT_ID: '',
      AGENT_OS_EXT_NOTIFICATIONS_SMS_PROVIDER: 'twilio',
      AGENT_OS_EXT_NOTIFICATIONS_SMS_ACCOUNT_SID: 'AC123',
      AGENT_OS_EXT_NOTIFICATIONS_SMS_AUTH_TOKEN: 'token',
      AGENT_OS_EXT_NOTIFICATIONS_SMS_FROM: '+15550000000',
    });

    expect(env.AGENT_OS_EXT_NOTIFICATIONS_EMAIL_PROVIDER).toBe('resend');
    expect(env.AGENT_OS_EXT_NOTIFICATIONS_EMAIL_API_KEY).toBe('re_secret');
    expect(env.AGENT_OS_EXT_NOTIFICATIONS_EMAIL_FROM).toBe(
      'AgentOS <noreply@example.com>',
    );
    expect(env).not.toHaveProperty(
      'AGENT_OS_EXT_NOTIFICATIONS_EMAIL_ACCOUNT_ID',
    );
    expect(env.AGENT_OS_EXT_NOTIFICATIONS_SMS_PROVIDER).toBe('twilio');
    expect(env.AGENT_OS_EXT_NOTIFICATIONS_SMS_AUTH_TOKEN).toBe('token');
  });

  test('lets Worker values override defaults', () => {
    const env = collectContainerEnv({
      PORT: '9090',
      NODE_ENV: 'production',
    });
    expect(env.PORT).toBe('9090');
  });
});
