import { createApp, loadRoutes, serveFunctions } from '@agentos/core/api';
import { publish } from '@agentos/core/api/events';

import payInvoice from '../functions/pay-invoice';

const PORT = Number(Bun.env.AGENT_OS_EXT_INVOICE_BOT_PORT ?? 6102);

const app = createApp({
  // Scheduler HMAC is the auth for durable invokes (ticket 140).
  openApiPrefixes: ['/_functions'],
});
await loadRoutes(app, `${import.meta.dir}/routes`);
serveFunctions(app, [payInvoice], {
  publish: async (topic, payload) => {
    await publish(topic, payload);
  },
});

const server = Bun.serve({
  port: PORT,
  fetch: app.fetch,
});

console.log(
  `[agentos invoice-bot] listening on http://127.0.0.1:${server.port} (proxy /api/ext/invoice-bot/*)`,
);
