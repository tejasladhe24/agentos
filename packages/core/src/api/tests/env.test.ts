import { createEnv } from '@t3-oss/env-core';
import { describe, expect, test } from 'bun:test';
import { z } from 'zod';

import {
  assertExtKey,
  assertGlobalKey,
  extDomain,
  extKeyPrefix,
  platformKeys,
} from '@agentos/core/api/env';
import { keys as aiKeys } from '@agentos/core/builtins/ai/env';
import { keys as auditKeys } from '@agentos/core/builtins/audit/env';
import { keys as authKeys } from '@agentos/core/builtins/auth/env';
import { keys as cacheStoreKeys } from '@agentos/core/builtins/cache-store/env';
import { keys as dbStoreKeys } from '@agentos/core/builtins/db-store/env';
import { keys as eventsKeys } from '@agentos/core/builtins/events/env';
import { keys as filesKeys } from '@agentos/core/builtins/files/env';
import { keys as hitlKeys } from '@agentos/core/builtins/hitl/env';
import { keys as notificationsKeys } from '@agentos/core/builtins/notifications/env';
import { keys as secretsKeys } from '@agentos/core/builtins/secrets/env';
import { keys as vectorStoreKeys } from '@agentos/core/builtins/vector-store/env';

const PG_URL = 'postgres://agentos:agentos@127.0.0.1:5432/agentos';

describe('env naming helpers', () => {
  test('extDomain uppercases and replaces hyphens', () => {
    expect(extDomain('auth')).toBe('AUTH');
    expect(extDomain('db-store')).toBe('DB_STORE');
    expect(extDomain('cache-store')).toBe('CACHE_STORE');
    expect(extDomain('demo')).toBe('DEMO');
  });

  test('extKeyPrefix builds AGENT_OS_EXT_<DOMAIN>_', () => {
    expect(extKeyPrefix('auth')).toBe('AGENT_OS_EXT_AUTH_');
    expect(extKeyPrefix('db-store')).toBe('AGENT_OS_EXT_DB_STORE_');
    expect(extKeyPrefix('cache-store')).toBe('AGENT_OS_EXT_CACHE_STORE_');
    expect(extKeyPrefix('DB_STORE')).toBe('AGENT_OS_EXT_DB_STORE_');
  });

  test('assertGlobalKey accepts only AGENT_OS_GLOBAL_*', () => {
    expect(() => assertGlobalKey('AGENT_OS_GLOBAL_NODE_ENV')).not.toThrow();
    expect(() => assertGlobalKey('NODE_ENV')).toThrow(/AGENT_OS_GLOBAL_/);
  });

  test('assertExtKey enforces domain prefix', () => {
    expect(() =>
      assertExtKey('AGENT_OS_EXT_AUTH_SECRET', 'auth'),
    ).not.toThrow();
    expect(() => assertExtKey('AGENT_OS_EXT_DEMO_GREETING', 'auth')).toThrow(
      /AGENT_OS_EXT_AUTH_/,
    );
  });
});

describe('createEnv extends keys()', () => {
  test('merges platform + extension keys with defaults when Postgres URLs are provided', () => {
    const base = {
      AGENT_OS_EXT_AUTH_DB: PG_URL,
      AGENT_OS_EXT_DB_STORE_DATABASE_URL: PG_URL,
    };
    const env = createEnv({
      extends: [
        platformKeys(base),
        authKeys(base),
        dbStoreKeys(base),
        cacheStoreKeys(base),
        aiKeys(base),
        hitlKeys(base),
        eventsKeys(base),
        filesKeys(base),
        notificationsKeys(base),
        secretsKeys(base),
        auditKeys(base),
        vectorStoreKeys(base),
      ],
      server: {},
      clientPrefix: 'AGENT_OS_APP_CLIENT',
      client: {},
      runtimeEnv: base,
      emptyStringAsUndefined: true,
    });

    expect(env.AGENT_OS_EXT_AUTH_SECRET).toBe(
      'agentos-dev-auth-secret-min-32-chars!!',
    );
    expect(env.AGENT_OS_GLOBAL_APP_ORIGIN).toBeUndefined();
    expect(env.AGENT_OS_EXT_AUTH_PORT).toBe(6110);
    expect(env.AGENT_OS_EXT_DB_STORE_PORT).toBe(6111);
    expect(env.AGENT_OS_EXT_CACHE_STORE_PORT).toBe(6112);
    expect(env.AGENT_OS_EXT_AI_PORT).toBe(6113);
    expect(env.AGENT_OS_EXT_HITL_PORT).toBe(6114);
    expect(env.AGENT_OS_EXT_HITL_DB_STORE_HOST).toBe('127.0.0.1');
    expect(env.AGENT_OS_EXT_HITL_DB_STORE_PORT).toBe(6111);
    expect(env.AGENT_OS_EXT_EVENTS_PORT).toBe(6115);
    expect(env.AGENT_OS_EXT_EVENTS_DB_STORE_HOST).toBe('127.0.0.1');
    expect(env.AGENT_OS_EXT_EVENTS_DB_STORE_PORT).toBe(6111);
    expect(env.AGENT_OS_EXT_EVENTS_LEASE_MS).toBe(30_000);
    expect(env.AGENT_OS_EXT_EVENTS_MAX_ATTEMPTS).toBe(5);
    expect(env.AGENT_OS_EXT_EVENTS_TICK_MS).toBe(1_000);
    expect(env.AGENT_OS_EXT_FILES_PORT).toBe(6116);
    expect(env.AGENT_OS_EXT_NOTIFICATIONS_PORT).toBe(6117);
    expect(env.AGENT_OS_EXT_NOTIFICATIONS_DB_STORE_HOST).toBe('127.0.0.1');
    expect(env.AGENT_OS_EXT_NOTIFICATIONS_DB_STORE_PORT).toBe(6111);
    expect(env.AGENT_OS_EXT_SECRETS_PORT).toBe(6118);
    expect(env.AGENT_OS_EXT_AUDIT_PORT).toBe(6119);
    expect(env.AGENT_OS_EXT_VECTOR_STORE_PORT).toBe(6120);
    expect(env.AGENT_OS_EXT_VECTOR_STORE_MODE).toBe('auto');
    expect(env.AGENT_OS_EXT_VECTOR_STORE_DIMENSIONS).toBe(1536);
    expect(env.AGENT_OS_EXT_AUTH_DB).toBe(PG_URL);
    expect(env.AGENT_OS_EXT_DB_STORE_DATABASE_URL).toBe(PG_URL);
    expect(env.AGENT_OS_GLOBAL_NODE_ENV).toBeUndefined();
  });

  test('auth and db-store keys fail fast when Postgres URLs are missing or non-Postgres', () => {
    const prevError = console.error;
    console.error = () => {};
    try {
      expect(() => authKeys({})).toThrow();
      expect(() =>
        authKeys({ AGENT_OS_EXT_AUTH_DB: '/tmp/auth.sqlite' }),
      ).toThrow();
      expect(() => dbStoreKeys({})).toThrow();
      expect(() =>
        dbStoreKeys({ AGENT_OS_EXT_DB_STORE_DATABASE_URL: '/tmp/db.sqlite' }),
      ).toThrow();
    } finally {
      console.error = prevError;
    }
  });

  test('loads values from runtimeEnv via keys()', () => {
    const runtimeEnv = {
      AGENT_OS_GLOBAL_NODE_ENV: 'test',
      AGENT_OS_GLOBAL_APP_ORIGIN: 'https://app.example.com',
      AGENT_OS_EXT_AUTH_SECRET: 'custom-secret-at-least-32-characters!!',
      AGENT_OS_EXT_AUTH_PORT: '6120',
      AGENT_OS_EXT_AUTH_DB: PG_URL,
      AGENT_OS_EXT_AUTH_SEED_DEMO: 'false',
    };
    const env = createEnv({
      extends: [platformKeys(runtimeEnv), authKeys(runtimeEnv)],
      server: {},
      clientPrefix: 'AGENT_OS_APP_CLIENT',
      client: {},
      runtimeEnv,
      emptyStringAsUndefined: true,
    });

    expect(env.AGENT_OS_GLOBAL_NODE_ENV).toBe('test');
    expect(env.AGENT_OS_GLOBAL_APP_ORIGIN).toBe('https://app.example.com');
    expect(env.AGENT_OS_EXT_AUTH_SECRET).toBe(
      'custom-secret-at-least-32-characters!!',
    );
    expect(env.AGENT_OS_EXT_AUTH_PORT).toBe(6120);
    expect(env.AGENT_OS_EXT_AUTH_DB).toBe(PG_URL);
    expect(env.AGENT_OS_EXT_AUTH_SEED_DEMO).toBe('false');
  });

  test('production auth keys require AGENT_OS_EXT_AUTH_SECRET', () => {
    const prevError = console.error;
    console.error = () => {};
    try {
      expect(() =>
        authKeys({
          AGENT_OS_GLOBAL_NODE_ENV: 'production',
          AGENT_OS_EXT_AUTH_DB: PG_URL,
        }),
      ).toThrow();
    } finally {
      console.error = prevError;
    }

    const env = authKeys({
      NODE_ENV: 'production',
      AGENT_OS_EXT_AUTH_SECRET: 'production-secret-at-least-32-characters!!',
      AGENT_OS_EXT_AUTH_DB: PG_URL,
    });
    expect(env.AGENT_OS_EXT_AUTH_SECRET).toBe(
      'production-secret-at-least-32-characters!!',
    );
  });

  test('treats empty string as undefined (defaults apply)', () => {
    const runtimeEnv = {
      AGENT_OS_EXT_AUTH_SECRET: '',
      AGENT_OS_EXT_AUTH_DB: PG_URL,
    };
    const env = authKeys(runtimeEnv);

    expect(env.AGENT_OS_EXT_AUTH_SECRET).toBe(
      'agentos-dev-auth-secret-min-32-chars!!',
    );
    expect(env.AGENT_OS_EXT_AUTH_DB).toBe(PG_URL);
  });

  test('fails fast on required key missing', () => {
    expect(() =>
      createEnv({
        server: {
          AGENT_OS_EXT_DEMO_TOKEN: z.string().min(1),
        },
        clientPrefix: 'AGENT_OS_EXT_DEMO_CLIENT',
        client: {},
        runtimeEnv: {},
        emptyStringAsUndefined: true,
        // Avoid t3-env's default console.error noise in CI output.
        onValidationError: () => {
          throw new Error('Invalid environment variables');
        },
      }),
    ).toThrow(/Invalid environment variables/);
  });
});
