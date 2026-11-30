import { createApproval } from '@agentos/core/api/hitl';
import { defineFunction } from '@agentos/core/api/functions';

/**
 * Approval-gated payout (ticket 140). Triggered by
 * `invoice.approved-for-payment`; suspends on HITL until resolved.
 */
export default defineFunction(
  { id: 'pay-invoice', on: 'invoice.approved-for-payment' },
  async ({ event, step }) => {
    const data =
      event.data && typeof event.data === 'object' && !Array.isArray(event.data)
        ? (event.data as Record<string, unknown>)
        : {};
    const vendor =
      typeof data.vendor === 'string' ? data.vendor : 'unknown vendor';
    const amount = data.amount;
    const currency = typeof data.currency === 'string' ? data.currency : 'USD';

    const approval = await step.run('request-approval', async (ctx) =>
      createApproval({
        title: `Pay ${vendor}`,
        body: `Approve payout of ${currency} ${String(amount ?? '')}`,
        source: 'invoice-bot',
        userId: event.userId,
        // hitl_approvals is a platform collection — orgId must be __platform__.
        orgId: '__platform__',
        idempotencyKey: ctx.idempotencyKey,
        metadata: {
          vendor,
          amount,
          currency,
          invoiceId: data.invoiceId,
          ...(event.orgId ? { tenantOrgId: event.orgId } : {}),
        },
      }),
    );

    const decision = await step.waitForEvent('await-decision', {
      event: 'hitl.resolved',
      match: 'data.approvalId',
      value: approval.id,
      timeout: '7d',
    });

    const decisionData =
      decision && typeof decision === 'object' && !Array.isArray(decision)
        ? (decision as Record<string, unknown>)
        : null;
    if (decisionData?.decision !== 'approved') {
      return { paid: false, reason: decisionData?.decision ?? 'timeout' };
    }

    return step.run('pay', async (ctx) => ({
      paid: true,
      vendor,
      amount,
      currency,
      idempotencyKey: ctx.idempotencyKey,
    }));
  },
);
