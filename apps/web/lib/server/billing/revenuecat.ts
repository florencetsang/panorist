/**
 * RevenueCat REST API (v1): the billing source of truth for App Store, Play
 * Store and Stripe purchases. The app user id is always our `users.id`.
 *
 * We never trust webhook payloads for state: every event triggers a fresh
 * GET of the subscriber, which `parseSubscriber` turns into our mirror row.
 */

import 'server-only';

import type { Subscription, SubscriptionStatus } from '@panorist/core/types';
import { isPlainObject } from '@panorist/core/validation';

const API = 'https://api.revenuecat.com/v1';
const TIMEOUT_MS = 10_000;

type Json = Record<string, unknown>;

const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const obj = (v: unknown): Json => (isPlainObject(v) ? v : {});
const time = (v: unknown): number | null => {
  const s = str(v);
  if (!s) return null;
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? null : ms;
};

/**
 * Our mirror of the subscriber's `entitlement`, from a `GET /subscribers/:id`
 * body. Null when they never bought anything (no row is kept).
 */
export function parseSubscriber(
  body: unknown,
  entitlement: string,
  now: Date,
): Subscription | null {
  const subscriber = obj(obj(body).subscriber);
  const subscriptions = obj(subscriber.subscriptions);
  const entitlements = obj(subscriber.entitlements);
  const ent = isPlainObject(entitlements[entitlement]) ? entitlements[entitlement] : null;

  // The product behind the entitlement; without one, the latest-expiring
  // purchase (for the store and product shown in the app).
  const latest = Object.keys(subscriptions).sort(
    (a, b) =>
      (time(obj(subscriptions[b]).expires_date) ?? 0) -
      (time(obj(subscriptions[a]).expires_date) ?? 0),
  )[0];
  const productId = (ent && str(ent.product_identifier)) ?? latest ?? null;
  if (!ent && !productId) return null;
  const product = productId ? obj(subscriptions[productId]) : {};

  const nowMs = now.getTime();
  const expiresMs = time(ent ? ent.expires_date : product.expires_date);
  const graceMs = time(ent?.grace_period_expires_date ?? product.grace_period_expires_date);
  // An entitlement with a null expiry is a lifetime or open-ended grant.
  const active =
    ent !== null &&
    (ent.expires_date === null ||
      (expiresMs !== null && expiresMs > nowMs) ||
      (graceMs !== null && graceMs > nowMs));

  let status: SubscriptionStatus;
  if (!active) status = 'expired';
  else if (str(product.billing_issues_detected_at)) status = 'grace';
  else if (str(product.unsubscribe_detected_at)) status = 'canceled';
  else if (product.period_type === 'trial') status = 'trialing';
  else status = 'active';

  const neverExpires = ent !== null && ent.expires_date === null;
  const expiry = graceMs !== null ? Math.max(graceMs, expiresMs ?? 0) : expiresMs;

  return {
    status,
    store: str(product.store),
    productId,
    expiresAt: neverExpires || expiry === null ? null : new Date(expiry),
    willRenew: status === 'active' || status === 'trialing' || status === 'grace',
    managementUrl: str(subscriber.management_url),
  };
}

/**
 * Our users this webhook event concerns: the app user, their aliases and
 * both sides of a TRANSFER. Anything that isn't a uuid (e.g. RevenueCat's
 * anonymous ids) is ignored; callers still check the users exist.
 */
export function eventUserIds(event: unknown, isUuid: (v: unknown) => boolean): string[] {
  const e = obj(event);
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const candidates = [
    e.app_user_id,
    e.original_app_user_id,
    ...list(e.aliases),
    ...list(e.transferred_from),
    ...list(e.transferred_to),
  ];
  return [...new Set(candidates.filter((v): v is string => isUuid(v)))];
}

async function call(url: string, init: RequestInit): Promise<Response> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`RevenueCat ${init.method ?? 'GET'} answered ${res.status}`);
  return res;
}

/** The raw subscriber (RevenueCat creates an empty one if unknown). */
export async function fetchSubscriber(appUserId: string, secretKey: string): Promise<unknown> {
  const res = await call(`${API}/subscribers/${encodeURIComponent(appUserId)}`, {
    headers: { authorization: `Bearer ${secretKey}` },
  });
  return res.json();
}

/**
 * Attribute a Stripe purchase (checkout session or subscription id) to the
 * app user. Idempotent on RevenueCat's side.
 */
export async function sendStripePurchase(
  appUserId: string,
  fetchToken: string,
  stripePublicKey: string,
): Promise<void> {
  await call(`${API}/receipts`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${stripePublicKey}`,
      'content-type': 'application/json',
      'x-platform': 'stripe',
    },
    body: JSON.stringify({ app_user_id: appUserId, fetch_token: fetchToken }),
  });
}
