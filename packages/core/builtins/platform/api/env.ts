import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod';

import { PLATFORM_PORT } from './lib/constants';

type RuntimeEnv = Record<string, string | undefined>;

export const keys = (runtimeEnv: RuntimeEnv = Bun.env) =>
  createEnv({
    server: {
      AGENT_OS_EXT_PLATFORM_PORT: z.coerce
        .number()
        .int()
        .positive()
        .default(PLATFORM_PORT),
      /** Base64 or hex 32-byte key that encrypts BYO database strings. */
      AGENT_OS_PLATFORM_SECRETS_KEY: z.string().optional(),
    },
    clientPrefix: 'AGENT_OS_EXT_PLATFORM_CLIENT',
    client: {},
    runtimeEnv: {
      AGENT_OS_EXT_PLATFORM_PORT: runtimeEnv.AGENT_OS_EXT_PLATFORM_PORT,
      AGENT_OS_PLATFORM_SECRETS_KEY: runtimeEnv.AGENT_OS_PLATFORM_SECRETS_KEY,
    },
    emptyStringAsUndefined: true,
  });
