/**
 * Where Stripe sends the reader back to: the production alias on Vercel,
 * else this request's origin (local dev, previews).
 */

import 'server-only';

import { env } from '../env.ts';

export function returnOrigin(request: Request): string {
  return env.productionOrigin() ?? new URL(request.url).origin;
}
