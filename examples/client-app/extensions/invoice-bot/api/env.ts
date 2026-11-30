import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod';

type RuntimeEnv = Record<string, string | undefined>;

export const keys = (runtimeEnv: RuntimeEnv = Bun.env) =>
  createEnv({
    server: {
      AGENT_OS_EXT_INVOICE_BOT_PORT: z.coerce
        .number()
        .int()
        .positive()
        .default(6102),
    },
    clientPrefix: 'AGENT_OS_EXT_INVOICE_BOT_CLIENT',
    client: {},
    runtimeEnv: {
      AGENT_OS_EXT_INVOICE_BOT_PORT: runtimeEnv.AGENT_OS_EXT_INVOICE_BOT_PORT,
    },
    emptyStringAsUndefined: true,
  });
