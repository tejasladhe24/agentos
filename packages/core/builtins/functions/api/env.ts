import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod';

import {
  DEFAULT_CLAIM_LIMIT,
  DEFAULT_DB_STORE_PORT,
  DEFAULT_LEASE_MS,
  DEFAULT_MAX_ATTEMPTS,
  DEFAULT_TICK_MS,
  FUNCTIONS_PORT,
} from './lib/constants';

type RuntimeEnv = Record<string, string | undefined>;

/** functions extension env (`AGENT_OS_EXT_FUNCTIONS_*`). */
export const keys = (runtimeEnv: RuntimeEnv = Bun.env) =>
  createEnv({
    server: {
      AGENT_OS_EXT_FUNCTIONS_PORT: z.coerce
        .number()
        .int()
        .positive()
        .default(FUNCTIONS_PORT),
      AGENT_OS_EXT_FUNCTIONS_DB_STORE_PORT: z.coerce
        .number()
        .int()
        .positive()
        .default(DEFAULT_DB_STORE_PORT),
      AGENT_OS_EXT_FUNCTIONS_DB_STORE_HOST: z
        .string()
        .min(1)
        .default('127.0.0.1'),
      AGENT_OS_EXT_FUNCTIONS_TICK_MS: z.coerce
        .number()
        .int()
        .positive()
        .default(DEFAULT_TICK_MS),
      AGENT_OS_EXT_FUNCTIONS_LEASE_MS: z.coerce
        .number()
        .int()
        .positive()
        .default(DEFAULT_LEASE_MS),
      AGENT_OS_EXT_FUNCTIONS_MAX_ATTEMPTS: z.coerce
        .number()
        .int()
        .positive()
        .default(DEFAULT_MAX_ATTEMPTS),
      AGENT_OS_EXT_FUNCTIONS_CLAIM_LIMIT: z.coerce
        .number()
        .int()
        .positive()
        .default(DEFAULT_CLAIM_LIMIT),
      AGENT_OS_FUNCTIONS_HMAC_SECRET: z.string().min(1).optional(),
      AGENT_OS_FUNCTIONS_REGISTRY: z.string().optional(),
      AGENT_OS_FUNCTIONS_DISABLED_EXTENSIONS: z.string().optional(),
      AGENT_OS_EVENTS_API_BASE: z.string().optional(),
      AGENT_OS_EVENTS_SERVICE_TOKEN: z.string().optional(),
    },
    clientPrefix: 'AGENT_OS_EXT_FUNCTIONS_CLIENT',
    client: {},
    runtimeEnv: {
      AGENT_OS_EXT_FUNCTIONS_PORT: runtimeEnv.AGENT_OS_EXT_FUNCTIONS_PORT,
      AGENT_OS_EXT_FUNCTIONS_DB_STORE_PORT:
        runtimeEnv.AGENT_OS_EXT_FUNCTIONS_DB_STORE_PORT ??
        runtimeEnv.AGENT_OS_EXT_DB_STORE_PORT,
      AGENT_OS_EXT_FUNCTIONS_DB_STORE_HOST:
        runtimeEnv.AGENT_OS_EXT_FUNCTIONS_DB_STORE_HOST,
      AGENT_OS_EXT_FUNCTIONS_TICK_MS: runtimeEnv.AGENT_OS_EXT_FUNCTIONS_TICK_MS,
      AGENT_OS_EXT_FUNCTIONS_LEASE_MS:
        runtimeEnv.AGENT_OS_EXT_FUNCTIONS_LEASE_MS,
      AGENT_OS_EXT_FUNCTIONS_MAX_ATTEMPTS:
        runtimeEnv.AGENT_OS_EXT_FUNCTIONS_MAX_ATTEMPTS,
      AGENT_OS_EXT_FUNCTIONS_CLAIM_LIMIT:
        runtimeEnv.AGENT_OS_EXT_FUNCTIONS_CLAIM_LIMIT,
      AGENT_OS_FUNCTIONS_HMAC_SECRET: runtimeEnv.AGENT_OS_FUNCTIONS_HMAC_SECRET,
      AGENT_OS_FUNCTIONS_REGISTRY: runtimeEnv.AGENT_OS_FUNCTIONS_REGISTRY,
      AGENT_OS_FUNCTIONS_DISABLED_EXTENSIONS:
        runtimeEnv.AGENT_OS_FUNCTIONS_DISABLED_EXTENSIONS,
      AGENT_OS_EVENTS_API_BASE: runtimeEnv.AGENT_OS_EVENTS_API_BASE,
      AGENT_OS_EVENTS_SERVICE_TOKEN: runtimeEnv.AGENT_OS_EVENTS_SERVICE_TOKEN,
    },
    emptyStringAsUndefined: true,
  });
