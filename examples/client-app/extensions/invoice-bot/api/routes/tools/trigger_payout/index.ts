import { publish } from '@agentos/core/api/events';
import type { AppContext } from '@agentos/core/api';

/** Publish `invoice.approved-for-payment` to start the durable payout run. */
export async function POST(c: AppContext): Promise<Response> {
  const body = (await c.req.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const vendor =
    typeof body?.vendor === 'string' ? body.vendor : 'Acme Supplies';
  const amount = typeof body?.amount === 'number' ? body.amount : 100;
  const currency = typeof body?.currency === 'string' ? body.currency : 'USD';
  const invoiceId =
    typeof body?.invoiceId === 'string' ? body.invoiceId : crypto.randomUUID();
  const userId = typeof body?.userId === 'string' ? body.userId : undefined;
  const orgId = typeof body?.orgId === 'string' ? body.orgId : undefined;

  const payload = {
    invoiceId,
    vendor,
    amount,
    currency,
    ...(userId ? { userId } : {}),
    ...(orgId ? { orgId } : {}),
  };
  const event = await publish('invoice.approved-for-payment', payload);
  return c.json({ event, payload }, { status: 202 });
}
