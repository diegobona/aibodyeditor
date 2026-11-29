/** Classify connection failures without logging database URLs or raw messages. */
export function isTransientDatabaseError(error: unknown): boolean {
  const codes = new Set(['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN',
    '08000', '08001', '08003', '08006', '08007', '08P01', '57P01', '57P02', '57P03']);
  let current = error;
  for (let depth = 0; current && typeof current === 'object' && depth < 5; depth++) {
    const value = current as { code?: unknown; message?: unknown; cause?: unknown };
    if (typeof value.code === 'string' && codes.has(value.code)) return true;
    if (typeof value.message === 'string' && /^(?:Connection terminated(?: unexpectedly| due to connection timeout)?|Client has encountered a connection error and is not queryable|timeout exceeded when trying to connect|Connection closed)\.?$/i.test(value.message)) return true;
    current = value.cause;
  }
  return false;
}
