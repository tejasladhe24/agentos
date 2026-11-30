import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod';

import { PLANS_PORT } from './lib/constants';

type RuntimeEnv = Record<string, string | undefined>;

export const keys = (runtimeEnv: RuntimeEnv = Bun.env) =>
  createEnv({
    server: {
      AGENT_OS_EXT_PLANS_PORT: z.coerce
        .number()
        .int()
        .positive()
        .default(PLANS_PORT),
    },
    clientPrefix: 'AGENT_OS_EXT_PLANS_CLIENT',
    client: {},
    runtimeEnv: {
      AGENT_OS_EXT_PLANS_PORT: runtimeEnv.AGENT_OS_EXT_PLANS_PORT,
    },
    emptyStringAsUndefined: true,
  });
