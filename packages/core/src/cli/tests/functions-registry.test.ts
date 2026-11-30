import { describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { buildFunctionsRegistryEnv } from '../lib/functions-registry';

describe('buildFunctionsRegistryEnv (ticket 140)', () => {
  test('routes TS functions to Bun and meta.functions to service port', () => {
    const dir = mkdtempSync(join(tmpdir(), 'agentos-fn-reg-'));
    try {
      const ext = join(dir, 'invoice-bot');
      const fnDir = join(ext, 'functions');
      mkdirSync(fnDir, { recursive: true });
      writeFileSync(
        join(ext, 'meta.json'),
        JSON.stringify({
          api: { language: 'bun', port: 6102 },
          service: { root: '../services/x', port: 6202, mount: '/_service' },
          functions: [
            { id: 'pay-invoice-py', on: 'invoice.approved-for-payment' },
          ],
        }),
      );
      writeFileSync(
        join(fnDir, 'pay-invoice.ts'),
        `export default defineFunction({ id: 'pay-invoice', on: 'invoice.approved-for-payment' }, async () => {});`,
      );

      const raw = buildFunctionsRegistryEnv(dir);
      expect(raw).toBeTruthy();
      const entries = JSON.parse(raw!) as Array<{
        id: string;
        invokeUrl: string;
      }>;
      const byId = Object.fromEntries(entries.map((e) => [e.id, e.invokeUrl]));
      expect(byId['pay-invoice']).toBe(
        'http://127.0.0.1:6102/_functions/pay-invoice',
      );
      expect(byId['pay-invoice-py']).toBe(
        'http://127.0.0.1:6202/_functions/pay-invoice-py',
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
