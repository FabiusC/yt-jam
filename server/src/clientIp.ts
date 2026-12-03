import type { IncomingHttpHeaders } from 'node:http';

export function clientIp(headers: IncomingHttpHeaders, remoteAddress: string): string {
  if (process.env.TRUST_PROXY === '1') {
    // Only the last hop was appended by our own proxy; earlier ones are client-controlled.
    const lastHop = String(headers['x-forwarded-for'] ?? '').split(',').pop()?.trim();
    if (lastHop) return lastHop;
  }
  return remoteAddress;
}
