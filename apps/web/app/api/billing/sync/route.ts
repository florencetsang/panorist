/**
 * POST /api/billing/sync  body {stripeSessionId?} — refresh the caller's
 * subscription from RevenueCat right after a purchase (webhooks may lag),
 * first linking a completed web checkout when a session id is given.
 * Answers the fresh GET /api/features body.
 */

import { requireUser } from '../../../../lib/server/auth/require-user.ts';
import {
  featuresFor,
  linkStripeCheckout,
  refreshSubscription,
} from '../../../../lib/server/billing/service.ts';
import { jsonError, readJsonObject } from '../../../../lib/server/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SESSION_ID = /^cs_[A-Za-z0-9_]{1,250}$/;

export async function POST(request: Request): Promise<Response> {
  const user = await requireUser(request);
  if (user instanceof Response) return user;

  const body = (await readJsonObject(request)) ?? {};
  const { stripeSessionId } = body;
  if (
    stripeSessionId !== undefined &&
    !(typeof stripeSessionId === 'string' && SESSION_ID.test(stripeSessionId))
  ) {
    return jsonError(400, 'stripeSessionId must be a Checkout Session id');
  }

  try {
    if (stripeSessionId) {
      const linked = await linkStripeCheckout(user.id, stripeSessionId);
      if (linked === 'not-found') return jsonError(404, 'checkout session not found');
      if (linked === 'incomplete') return jsonError(409, 'checkout is not complete');
      // 'linked' already refreshed; 'unconfigured' falls through to a no-op refresh.
      if (linked !== 'linked') await refreshSubscription(user.id);
    } else {
      await refreshSubscription(user.id);
    }
    const features = await featuresFor(user.id);
    return features ? Response.json(features) : jsonError(404, 'user not found');
  } catch (err) {
    console.error('[api/billing/sync] failed', err);
    return jsonError(502, 'could not refresh the subscription');
  }
}
