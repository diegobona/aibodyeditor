import { expect, test, vi } from 'vitest';
import { isDisabledLoginPath, rejectDisabledLogin } from '../../../libs/auth/login-policy';

// Load the actual auth configuration with an isolated adapter and dummy OAuth credentials.
vi.mock('@libs/database', () => ({ db: {}, user: {}, account: {}, session: {}, verification: {}, isSqliteDialect: () => false }));
vi.mock('better-auth/adapters/drizzle', async () => {
  const { memoryAdapter } = await import('better-auth/adapters/memory');
  return { drizzleAdapter: () => memoryAdapter({ user: [], session: [], account: [], verification: [] }) };
});
vi.stubEnv('BETTER_AUTH_URL', 'https://auth.example.test');
vi.stubEnv('APP_BASE_URL', 'https://auth.example.test');
vi.stubEnv('BETTER_AUTH_SECRET', 'unit-test-only-secret-32-characters-long');
vi.stubEnv('GOOGLE_CLIENT_ID', 'unit-google-client');
vi.stubEnv('GOOGLE_CLIENT_SECRET', 'unit-google-secret');
const { auth } = await import('../../../libs/auth/auth');

const disabled = [
  '/sign-in/email', '/sign-up/email', '/request-password-reset', '/reset-password',
  '/reset-password/old-token', '/set-password', '/change-password',
  '/send-verification-email', '/verify-email', '/phone-number/send-otp', '/sign-in/phone-number',
];
test.each(disabled)('rejects disabled endpoint %s without issuing a session', async path => {
  const request = new Request('https://auth.example.test/api/auth' + path, {
    method: path === '/verify-email' || path.startsWith('/reset-password/') ? 'GET' : 'POST',
    headers: { Origin: 'https://auth.example.test', 'Content-Type': 'application/json' },
    ...(!(path === '/verify-email' || path.startsWith('/reset-password/')) ? { body: JSON.stringify({ email: 'test@example.invalid', password: 'Test123456!', name: 'Test', phoneNumber: '+12025550123' }) } : {}),
  });
  const response = await auth.handler(request);
  expect(response.status).toBe(404);
  expect(response.headers.get('set-cookie')).toBeNull();
});
test.each(['/sign-in/email/', '/sign-up/%65mail', '/reset-password/token', '/phone-number/send-otp'])('HTTP adapter rejects %s before auth/database initialization', path => {
  const response = rejectDisabledLogin(new Request('https://auth.example.test/api/auth' + path));
  expect(response?.status).toBe(404);
});
test.each(['/sign-in/social', '/callback/google', '/get-session', '/sign-out', '/list-accounts'])('preserves supported path %s', path => {
  expect(isDisabledLoginPath(path)).toBe(false);
  expect(rejectDisabledLogin(new Request('https://auth.example.test/api/auth' + path))).toBeUndefined();
});
test('Google OAuth initiation still uses the existing account linking and no email/password provider', async () => {
  expect(auth.options.emailAndPassword?.enabled).toBe(false);
  expect(Object.keys(auth.options.socialProviders!)).toEqual(['google']);
  expect(auth.options.account?.accountLinking?.enabled).toBe(true);
  expect(auth.options.plugins?.some(plugin => plugin.id === 'phone-number')).toBe(false);
  const response = await auth.handler(new Request('https://auth.example.test/api/auth/sign-in/social', {
    method: 'POST', headers: { Origin: 'https://auth.example.test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'google', callbackURL: 'https://auth.example.test/', disableRedirect: true }),
  }));
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(new URL(body.url).hostname).toBe('accounts.google.com');
  expect(new URL(body.url).searchParams.get('redirect_uri')).toBe('https://auth.example.test/api/auth/callback/google');
});
