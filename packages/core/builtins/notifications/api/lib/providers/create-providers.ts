import { createCloudflareEmailProvider } from './cloudflare';
import { createLogProvider } from './log';
import { createResendProvider } from './resend';
import { createTwilioProvider } from './twilio';
import type { ChannelProvider, SendResult } from './types';

export type ProviderEnv = {
  /**
   * Production process (`AGENT_OS_GLOBAL_NODE_ENV` or `NODE_ENV`). When true,
   * an unset or `log` email/SMS provider fails sends instead of logging them.
   */
  production?: boolean;
  emailProvider?: string;
  emailApiKey?: string;
  emailFrom?: string;
  /** Cloudflare account id (Email Sending REST). */
  emailAccountId?: string;
  smsProvider?: string;
  smsAccountSid?: string;
  smsAuthToken?: string;
  smsFrom?: string;
  fetchImpl?: typeof fetch;
};

export type NotificationProviders = {
  email: ChannelProvider;
  sms: ChannelProvider;
};

/**
 * Stands in for an unset `log` provider in production. Sending fails with the
 * env keys to set, so a missing provider is visible on the delivery record
 * instead of reported as `sent`.
 */
export function createUnconfiguredProvider(
  channel: 'email' | 'sms',
): ChannelProvider {
  const name = `unconfigured:${channel}`;
  const keys =
    channel === 'email'
      ? 'AGENT_OS_EXT_NOTIFICATIONS_EMAIL_PROVIDER (resend or cloudflare), AGENT_OS_EXT_NOTIFICATIONS_EMAIL_API_KEY, AGENT_OS_EXT_NOTIFICATIONS_EMAIL_FROM'
      : 'AGENT_OS_EXT_NOTIFICATIONS_SMS_PROVIDER (twilio), AGENT_OS_EXT_NOTIFICATIONS_SMS_ACCOUNT_SID, AGENT_OS_EXT_NOTIFICATIONS_SMS_AUTH_TOKEN, AGENT_OS_EXT_NOTIFICATIONS_SMS_FROM';
  const error = `${channel} provider is not configured in production. Set ${keys}.`;
  return {
    name,
    async send(): Promise<SendResult> {
      return { ok: false, provider: name, error };
    },
  };
}

function createEmailProvider(env: ProviderEnv): ChannelProvider {
  const emailName = (env.emailProvider ?? 'log').toLowerCase();
  if (emailName === 'resend') {
    return createResendProvider({
      apiKey: env.emailApiKey ?? '',
      from: env.emailFrom ?? '',
      fetchImpl: env.fetchImpl,
    });
  }
  if (emailName === 'cloudflare') {
    return createCloudflareEmailProvider({
      accountId: env.emailAccountId ?? '',
      apiToken: env.emailApiKey ?? '',
      from: env.emailFrom ?? '',
      fetchImpl: env.fetchImpl,
    });
  }
  return env.production
    ? createUnconfiguredProvider('email')
    : createLogProvider('email');
}

/** True for the production stand-in returned when no email/SMS provider is set. */
export function isUnconfiguredProvider(provider: ChannelProvider): boolean {
  return provider.name.startsWith('unconfigured:');
}

/** True when AgentOS or the host marks the process as production. */
export function isProductionRuntime(
  env: Record<string, string | undefined> = Bun.env,
): boolean {
  return (
    env.AGENT_OS_GLOBAL_NODE_ENV === 'production' ||
    env.NODE_ENV === 'production'
  );
}

/** Resolve email/SMS adapters from env (default: log sinks outside production). */
export function createProviders(env: ProviderEnv = {}): NotificationProviders {
  const smsName = (env.smsProvider ?? 'log').toLowerCase();

  const email = createEmailProvider(env);

  const sms =
    smsName === 'twilio'
      ? createTwilioProvider({
          accountSid: env.smsAccountSid ?? '',
          authToken: env.smsAuthToken ?? '',
          from: env.smsFrom ?? '',
          fetchImpl: env.fetchImpl,
        })
      : env.production
        ? createUnconfiguredProvider('sms')
        : createLogProvider('sms');

  return { email, sms };
}
