import type { EventsClient, OutboxMessage } from './scheduler';

type Env = Record<string, string | undefined>;

function eventsBase(env: Env): string {
  return (
    env.AGENT_OS_EVENTS_API_BASE?.replace(/\/+$/, '') || 'http://127.0.0.1:6115'
  );
}

function serviceHeaders(env: Env): Record<string, string> {
  const token = env.AGENT_OS_EVENTS_SERVICE_TOKEN?.trim();
  const headers: Record<string, string> = {
    'content-type': 'application/json',
  };
  if (token) {
    headers.authorization = `Bearer ${token}`;
    headers['x-agentos-service-token'] = token;
  }
  return headers;
}

export function createEventsClient(env: Env = Bun.env): EventsClient {
  return {
    async claim({ limit, topics }) {
      const res = await fetch(`${eventsBase(env)}/queue/claim`, {
        method: 'POST',
        headers: serviceHeaders(env),
        body: JSON.stringify({ limit, topics }),
      });
      if (!res.ok) {
        const detail = await res.text();
        throw new Error(
          `events claim failed (${res.status}): ${detail || res.statusText}`,
        );
      }
      const body = (await res.json()) as { messages?: OutboxMessage[] };
      return body.messages ?? [];
    },

    async ack(id) {
      const res = await fetch(`${eventsBase(env)}/queue/ack`, {
        method: 'POST',
        headers: serviceHeaders(env),
        body: JSON.stringify({ id }),
      });
      if (!res.ok) {
        const detail = await res.text();
        throw new Error(
          `events ack failed (${res.status}): ${detail || res.statusText}`,
        );
      }
    },

    async nack(id, error) {
      const res = await fetch(`${eventsBase(env)}/queue/nack`, {
        method: 'POST',
        headers: serviceHeaders(env),
        body: JSON.stringify({ id, ...(error ? { error } : {}) }),
      });
      if (!res.ok) {
        const detail = await res.text();
        throw new Error(
          `events nack failed (${res.status}): ${detail || res.statusText}`,
        );
      }
    },
  };
}
