/**
 * Billing: keeps our subscription mirror (and so `users.plan`) in step with
 * RevenueCat, and runs web checkout through Stripe. Routes call these.
 *
 * The client never sets a plan. State only ever comes from RevenueCat's
 * subscriber record, fetched by the server.
 */

import 'server-only';

import { PREMIUM_TRIAL_DAYS, type BillingInterval } from '@panorist/core/features';
import type { FeaturesWire, Subscription } from '@panorist/core/types';
import {
  getBillingProfile,
  getSubscription,
  getSubscriptionsToReconcile,
  saveSubscription,
  setStripeCustomerId,
} from '../db/billing.ts';
import { getAiCallsUsed, getInsightOpensUsed } from '../db/insights.ts';
import { env } from '../env.ts';
import { getEntitlements } from '../features.ts';
import { aiDay } from '../insights/service.ts';
import { mapLimit } from '../util/async.ts';
import { fetchSubscriber, parseSubscriber, sendStripePurchase } from './revenuecat.ts';
import { stripeClient } from './stripe.ts';

/**
 * Re-read the user's subscriber from RevenueCat and store it. A no-op when
 * billing isn't configured. Throws when RevenueCat can't be reached.
 */
export async function refreshSubscription(userId: string, now = new Date()): Promise<void> {
  const rc = env.revenueCat();
  if (!rc) return;
  const body = await fetchSubscriber(userId, rc.secretKey);
  await saveSubscription(userId, parseSubscriber(body, rc.entitlement, now));
}

/** Refresh each of our users in `ids`; failures are logged and skipped. Returns the successes. */
export async function refreshUsers(ids: readonly string[]): Promise<number> {
  let refreshed = 0;
  await mapLimit(ids, 3, async (id) => {
    try {
      await refreshSubscription(id);
      refreshed++;
    } catch (err) {
      console.error(`[billing] refresh failed for user ${id}`, err);
    }
  });
  return refreshed;
}

/**
 * Daily safety net for missed webhooks: re-check mirrored subscriptions that
 * should have lapsed or haven't been synced in a week.
 */
export async function reconcileSubscriptions(limit = 50): Promise<number> {
  if (!env.revenueCat()) return 0;
  return refreshUsers(await getSubscriptionsToReconcile(limit));
}

export async function featuresFor(userId: string, now = new Date()): Promise<FeaturesWire | null> {
  const entitlements = await getEntitlements(userId);
  if (!entitlements) return null;
  const day = aiDay(now);
  const [aiUsed, opensUsed, subscription] = await Promise.all([
    getAiCallsUsed(userId, day),
    getInsightOpensUsed(userId, day),
    getSubscription(userId),
  ]);
  return {
    plan: entitlements.plan,
    features: entitlements.features,
    dailyAiCalls: { limit: entitlements.dailyAiCalls, used: aiUsed },
    insightOpens: { limit: entitlements.limits.dailyInsightOpens, used: opensUsed },
    limits: entitlements.limits,
    appUserId: userId,
    subscription: subscription && toWire(subscription),
    billing: {
      webCheckout: stripeClient() !== null && env.revenueCat()?.stripePublicKey != null,
      trialEligible: subscription === null,
    },
  };
}

function toWire(s: Subscription): NonNullable<FeaturesWire['subscription']> {
  return { ...s, expiresAt: s.expiresAt ? new Date(s.expiresAt).toISOString() : null };
}

// ---------------------------------------------------------------------------
// Stripe (web)
// ---------------------------------------------------------------------------

export type CheckoutResult =
  | { status: 'ok'; url: string }
  | { status: 'unconfigured' }
  | { status: 'already-premium' }
  | { status: 'no-user' };

export async function createCheckout(
  userId: string,
  interval: BillingInterval,
  origin: string,
): Promise<CheckoutResult> {
  const stripe = stripeClient();
  const config = env.stripe();
  if (!stripe || !config) return { status: 'unconfigured' };
  const [profile, entitlements, subscription] = await Promise.all([
    getBillingProfile(userId),
    getEntitlements(userId),
    getSubscription(userId),
  ]);
  if (!profile || !entitlements) return { status: 'no-user' };
  if (entitlements.plan === 'premium') return { status: 'already-premium' };

  let customerId = profile.stripeCustomerId;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: profile.email,
      metadata: { app_user_id: userId },
    });
    customerId = await setStripeCustomerId(userId, customer.id);
  }

  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer: customerId,
    client_reference_id: userId,
    line_items: [
      { price: interval === 'yearly' ? config.priceYearly : config.priceMonthly, quantity: 1 },
    ],
    subscription_data: {
      metadata: { app_user_id: userId },
      // One trial per account, on any store.
      ...(subscription === null ? { trial_period_days: PREMIUM_TRIAL_DAYS } : {}),
    },
    allow_promotion_codes: true,
    success_url: `${origin}/billing/return?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/pricing`,
  });
  if (!session.url) throw new Error('Stripe returned a checkout session without a URL');
  return { status: 'ok', url: session.url };
}

export async function createPortal(userId: string, origin: string): Promise<string | null> {
  const stripe = stripeClient();
  const profile = await getBillingProfile(userId);
  if (!stripe || !profile?.stripeCustomerId) return null;
  const session = await stripe.billingPortal.sessions.create({
    customer: profile.stripeCustomerId,
    return_url: `${origin}/preferences`,
  });
  return session.url;
}

export type LinkCheckoutResult = 'linked' | 'not-found' | 'incomplete' | 'unconfigured';

/**
 * Attribute a completed Checkout Session to its user in RevenueCat, then
 * refresh. Only the user the session was created for may link it.
 */
export async function linkStripeCheckout(
  userId: string | null,
  sessionId: string,
): Promise<LinkCheckoutResult> {
  const stripe = stripeClient();
  const rc = env.revenueCat();
  if (!stripe || !rc?.stripePublicKey) return 'unconfigured';
  let session;
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId);
  } catch (err) {
    if (err instanceof Error && 'code' in err && err.code === 'resource_missing') {
      return 'not-found';
    }
    throw err;
  }
  const owner = session.client_reference_id;
  if (!owner || (userId !== null && owner !== userId)) return 'not-found';
  if (session.mode !== 'subscription' || session.status !== 'complete' || !session.subscription) {
    return 'incomplete';
  }
  const subscriptionId =
    typeof session.subscription === 'string' ? session.subscription : session.subscription.id;
  await sendStripePurchase(owner, subscriptionId, rc.stripePublicKey);
  await refreshSubscription(owner);
  return 'linked';
}

/**
 * Account deletion: deleting the Stripe customer cancels its subscriptions
 * immediately, so a deleted account is never charged again. Store
 * subscriptions can only be cancelled by the reader in the store.
 */
export async function deleteStripeCustomer(userId: string): Promise<void> {
  const stripe = stripeClient();
  const profile = await getBillingProfile(userId);
  if (!profile?.stripeCustomerId) return;
  if (!stripe) throw new Error('user has a Stripe customer but Stripe is not configured');
  try {
    await stripe.customers.del(profile.stripeCustomerId);
  } catch (err) {
    if (err instanceof Error && 'code' in err && err.code === 'resource_missing') return;
    throw err;
  }
}
