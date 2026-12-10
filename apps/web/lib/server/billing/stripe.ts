/**
 * Stripe, for web checkout only. The apps buy through the App Store and
 * Play Store (RevenueCat SDK); RevenueCat tracks all three.
 */

import 'server-only';

import Stripe from 'stripe';

import { env } from '../env.ts';

let client: { key: string; stripe: Stripe } | null = null;

/** Null when Stripe isn't configured. */
export function stripeClient(): Stripe | null {
  const config = env.stripe();
  if (!config) return null;
  if (client?.key !== config.secretKey) {
    client = {
      key: config.secretKey,
      stripe: new Stripe(config.secretKey, { maxNetworkRetries: 2, timeout: 15_000 }),
    };
  }
  return client.stripe;
}
