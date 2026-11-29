import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  Can,
  CanAll,
  CanAny,
  resolvePermissions,
} from '@agentos/core/client/components/can';
import { HostProvider } from '@agentos/core/client';
import { createStubHost } from './stub-host';

describe('resolvePermissions', () => {
  test('all requires every permission', async () => {
    const seen: string[] = [];
    const can = async (p: string) => {
      seen.push(p);
      return p !== 'deny';
    };
    expect(await resolvePermissions(can, ['a', 'b'], 'all')).toBe(true);
    expect(await resolvePermissions(can, ['a', 'deny'], 'all')).toBe(false);
    expect(seen).toContain('deny');
  });

  test('any allows when one passes', async () => {
    const can = async (p: string) => p === 'ok';
    expect(await resolvePermissions(can, ['no', 'ok'], 'any')).toBe(true);
    expect(await resolvePermissions(can, ['no', 'nope'], 'any')).toBe(false);
  });

  test('empty list and errors fail closed', async () => {
    expect(await resolvePermissions(async () => true, [], 'all')).toBe(false);
    expect(
      await resolvePermissions(
        async () => {
          throw new Error('unreachable');
        },
        ['x'],
        'all',
      ),
    ).toBe(false);
  });
});

describe('Can components', () => {
  test('fail closed on SSR / before effect (render nothing)', () => {
    const host = createStubHost();
    const html = renderToStaticMarkup(
      createElement(HostProvider, {
        host,
        children: createElement(Can, {
          permission: 'files.write',
          children: createElement('button', null, 'Write'),
        }),
      }),
    );
    expect(html).not.toContain('Write');
  });

  test('renders fallback while loading / denied on SSR', () => {
    const host = createStubHost();
    const html = renderToStaticMarkup(
      createElement(HostProvider, {
        host,
        children: createElement(Can, {
          permission: 'files.write',
          fallback: createElement('span', null, 'Nope'),
          children: createElement('button', null, 'Write'),
        }),
      }),
    );
    expect(html).toContain('Nope');
    expect(html).not.toContain('Write');
  });

  test('CanAny / CanAll also fail closed initially', () => {
    const host = createStubHost();
    const anyHtml = renderToStaticMarkup(
      createElement(HostProvider, {
        host,
        children: createElement(CanAny, {
          permissions: ['a', 'b'],
          children: createElement('em', null, 'Any'),
        }),
      }),
    );
    const allHtml = renderToStaticMarkup(
      createElement(HostProvider, {
        host,
        children: createElement(CanAll, {
          permissions: ['a', 'b'],
          children: createElement('em', null, 'All'),
        }),
      }),
    );
    expect(anyHtml).not.toContain('Any');
    expect(allHtml).not.toContain('All');
  });
});
