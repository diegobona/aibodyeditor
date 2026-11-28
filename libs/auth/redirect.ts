/** Keep post-login navigation on the current site, including query and hash. */
export function safeAuthReturnTo(value: string | null, origin: string, fallback = '/'): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(value)) {
    return fallback;
  }
  try {
    const target = new URL(value, origin);
    if (target.origin !== new URL(origin).origin) return fallback;
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return fallback;
  }
}
