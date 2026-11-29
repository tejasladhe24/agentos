import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { LoginPage } from '@agentos/core/shell/components';

describe('LoginPage', () => {
  test('renders sign-in form and optional links', () => {
    const html = renderToStaticMarkup(
      createElement(LoginPage, {
        allowSignUp: true,
        allowPasswordReset: true,
        afterSignInPath: '/',
        search: '',
      }),
    );
    expect(html).toContain('Welcome back');
    expect(html).toContain('login-email');
    expect(html).toContain('Forgot your password?');
    expect(html).toContain('Sign up');
    expect(html).toContain('data-slot="card"');
  });

  test('hides register/forgot when disabled', () => {
    const html = renderToStaticMarkup(
      createElement(LoginPage, {
        allowSignUp: false,
        allowPasswordReset: false,
        afterSignInPath: '/',
        search: '',
      }),
    );
    expect(html).not.toContain('Forgot your password?');
    expect(html).not.toContain('Sign up');
  });

  test.each([
    ['already', 'Your email is verified'],
    ['expired', 'has expired'],
    ['invalid', 'invalid or was already used'],
  ])('shows a notice for ?verify=%s', (verify, text) => {
    const html = renderToStaticMarkup(
      createElement(LoginPage, {
        allowSignUp: true,
        allowPasswordReset: true,
        afterSignInPath: '/',
        search: `?verify=${verify}`,
      }),
    );
    expect(html).toContain(text);
  });

  test('shows no verification notice without ?verify', () => {
    const html = renderToStaticMarkup(
      createElement(LoginPage, {
        allowSignUp: true,
        allowPasswordReset: true,
        afterSignInPath: '/',
        search: '?verify=bogus',
      }),
    );
    expect(html).not.toContain('verification link');
    expect(html).not.toContain('Your email is verified');
  });
});
