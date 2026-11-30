# Durable functions

Event-triggered, approval-gated workflows with memoized steps — without Temporal or Inngest.

## Author a function (Bun)

```ts
// extensions/invoice-bot/functions/pay-invoice.ts
import { defineFunction } from '@agentos/core/api/functions';
import { createApproval } from '@agentos/core/api/hitl';

export default defineFunction(
  { id: 'pay-invoice', on: 'invoice.approved-for-payment' },
  async ({ event, step }) => {
    const approval = await step.run('request-approval', (ctx) =>
      createApproval({
        title: `Pay ${event.data.vendor}`,
        source: 'invoice-bot',
        userId: event.userId,
        orgId: event.orgId,
        idempotencyKey: ctx.idempotencyKey,
      }),
    );
    const decision = await step.waitForEvent('await-decision', {
      event: 'hitl.resolved',
      match: 'data.approvalId',
      value: approval.id,
      timeout: '7d',
    });
    if (decision?.decision !== 'approved') return { paid: false };
    return step.run('pay', (ctx) =>
      payments.create({ ...event.data, idempotencyKey: ctx.idempotencyKey }),
    );
  },
);
```

Mount handlers in the extension API:

```ts
import { createApp, serveFunctions } from '@agentos/core/api';
import payInvoice from '../functions/pay-invoice';

const app = createApp({ openApiPrefixes: ['/_functions'] });
serveFunctions(app, [payInvoice]);
```

List `/_functions` under `meta.json` → `public.openApiPrefixes` so the gateway does not require a browser session (HMAC is the auth).

## Python twin

```python
from agentos import functions, hitl

@functions.define_function(id="pay-invoice-py", on="invoice.approved-for-payment.py")
async def pay_invoice_py(*, event, step, **_):
    ...

functions.serve_functions(app, [pay_invoice_py], mount_prefix="/_functions")
```

Declare Python functions in `meta.json` → `functions[]` (the Vite/CLI scanner also reads Bun `functions/*.ts`). Use a **distinct** `on` topic from the Bun twin so one publish does not create two runs/approvals.

## Determinism rules

1. Code between steps must be pure — no wall-clock branches, no random IDs outside `step.run`.
2. Side effects only inside `step.run`. Forward `ctx.idempotencyKey` (`sha256(runId:stepKey)`) to hitl / events / store.
3. On replay, completed steps return memoized results and are not re-executed.
4. Crashes after a side effect but before memo save are covered by that idempotency key (e.g. HITL create returns the existing approval).

## Identity and approvals

- Runs capture `userId` + `orgId` from the triggering event payload.
- Approvals created in a run are **per-user**: list/resolve only show the session user's items (`auth.org_join` and service principals keep broader access).
- `waitForEvent` default timeout is **7d**; timeout → step result `null`.

## Single vs multi-replica

- Run leases use a monotonically increasing **fencing epoch**; stale workers cannot overwrite newer step results.
- Prefer one active functions scheduler; multi-replica is lease-safe but unnecessary for most stacks.
- Disabled extensions → runs go `paused` (not failed); re-enable resumes them.

## Live smoke (`agentos dev`)

1. `POST /api/ext/invoice-bot/tools/trigger_payout` with `{ vendor, amount, userId, orgId }`.
2. Open `/ext/hitl` as that user — only their approval appears.
3. Approve → pay step runs once. Reject / wait for timeout → `{ paid: false }`.
4. Restart while `waiting`, then approve — run resumes from memo.
   EOF
