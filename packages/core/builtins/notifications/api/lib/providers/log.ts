import type { ChannelProvider, SendPayload, SendResult } from './types';

/** Dev / unset-env sink: logs the payload and reports success. */
export function createLogProvider(channel: 'email' | 'sms'): ChannelProvider {
  const name = `log:${channel}`;
  return {
    name,
    async send(payload: SendPayload): Promise<SendResult> {
      const subject =
        payload.subject !== undefined
          ? ` subject=${JSON.stringify(payload.subject)}`
          : '';
      // Print the body as real newlines (not JSON-escaped) so verification /
      // reset URLs sit on their own line and stay clickable in the terminal.
      const body = payload.body.replace(/\r\n/g, '\n');
      console.log(
        `[agentos notifications] ${name} → ${payload.to}${subject}\n${body}`,
      );
      return { ok: true, provider: name };
    },
  };
}
