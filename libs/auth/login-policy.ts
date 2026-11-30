/** Retired sign-in methods. Shared by the HTTP boundary and Better Auth hooks. */
export const disabledLoginPaths = [
  '/sign-in/email', '/sign-up/email', '/request-password-reset', '/forget-password',
  '/reset-password', '/change-password', '/set-password',
  '/send-verification-email', '/verify-email', '/phone-number', '/sign-in/phone-number',
] as const;

export function isDisabledLoginPath(path: string): boolean {
  try { path = decodeURIComponent(path); } catch { return true; }
  path = path.replace(/\/+$/, '');
  return disabledLoginPaths.some(base => path === base || path.startsWith(base + '/'));
}

/** Reject before initializing the database, even when an old client submits a form. */
export function rejectDisabledLogin(request: Request): Response | undefined {
  const path = new URL(request.url).pathname.slice('/api/auth'.length);
  if (isDisabledLoginPath(path)) return Response.json({ code: 'AUTH_METHOD_DISABLED' }, {
    status: 404, headers: { 'Cache-Control': 'no-store' },
  });
}
