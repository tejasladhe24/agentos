import { describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  assertUniqueFunctionIds,
  parseDefineFunctionSource,
  scanExtensionFunctions,
} from '../lib/scan-functions';

describe('scan functions (ticket 140)', () => {
  test('parses defineFunction options from source', () => {
    const source = `
      import { defineFunction } from '@agentos/core/api/functions';
      export default defineFunction(
        { id: 'pay-invoice', on: 'invoice.approved-for-payment', concurrency: 2 },
        async ({ step }) => ({ ok: true }),
      );
    `;
    const parsed = parseDefineFunctionSource(source, '/x/pay-invoice.ts');
    expect(parsed).toMatchObject({
      id: 'pay-invoice',
      on: ['invoice.approved-for-payment'],
      concurrency: 2,
    });
  });

  test('duplicate ids fail the scan', () => {
    const root = mkdtempSync(join(tmpdir(), 'agentos-fn-'));
    const fnDir = join(root, 'functions');
    mkdirSync(fnDir);
    writeFileSync(
      join(fnDir, 'a.ts'),
      `export default defineFunction({ id: 'dup', on: 'a' }, async () => {});`,
    );
    writeFileSync(
      join(fnDir, 'b.ts'),
      `export default defineFunction({ id: 'dup', on: 'b' }, async () => {});`,
    );
    expect(() => scanExtensionFunctions(root, undefined, 'ext')).toThrow(
      /duplicate function id/,
    );
  });

  test('assertUniqueFunctionIds across extensions', () => {
    expect(() =>
      assertUniqueFunctionIds([
        { id: 'a', functions: [{ id: 'shared', on: ['t'] }] },
        { id: 'b', functions: [{ id: 'shared', on: ['t'] }] },
      ]),
    ).toThrow(/duplicate function id/);
  });
});
