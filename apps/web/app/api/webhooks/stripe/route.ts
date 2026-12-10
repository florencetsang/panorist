/**
 * POST /api/webhooks/stripe — `checkout.session.completed` from Stripe,
 * verified with STRIPE_WEBHOOK_SECRET. Links the purchase to its user in
 * RevenueCat (in case the reader closed the tab before returning). Renewals
 * and cancellations reach us through RevenueCat, which also listens to Stripe.
 */

import { linkStripeCheckout } from '../../../../lib/server/billing/service.ts';
import { stripeClient } from '../../../../lib/server/billing/stripe.ts';
import { recordBillingEvent } from '../../../../lib/server/db/billing.ts';
import { env } from '../../../../lib/server/env.ts';
import { jsonError } from '../../../../lib/server/http.ts';
import { isUuid } from '@panorist/core/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  const stripe = stripeClient();
  const secret = env.stripeWebhookSecret();
  if (!stripe || !secret) {
    console.error('[webhooks/stripe] Stripe or STRIPE_WEBHOOK_SECRET is not set — refusing');
    return jsonError(500, 'server misconfigured');
  }
  const signature = request.headers.get('stripe-signature');
  if (!signature) return jsonError(400, 'missing signature');

  let event;
  try {
    event = await stripe.webhooks.constructEventAsync(await request.text(), signature, secret);
  } catch {
    return jsonError(400, 'invalid signature');
  }
  if (event.type !== 'checkout.session.completed') return Response.json({ ignored: true });

  const session = event.data.object;
  const userId = isUuid(session.client_reference_id) ? session.client_reference_id : null;
  try {
    const result = userId ? await linkStripeCheckout(null, session.id) : 'not-found';
    await recordBillingEvent({
      id: event.id,
      source: 'stripe',
      type: event.type,
      userId,
      payload: { session: session.id, result },
    });
    return Response.json({ result });
  } catch (err) {
    console.error('[webhooks/stripe] failed', err);
    return jsonError(500, 'internal error');
  }
}
