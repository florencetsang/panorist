/**
 * Billing storage: the mirrored Premium subscription (which also derives
 * `users.plan`), Stripe customer ids and the webhook audit log.
 */

import 'server-only';

import type { Subscription } from '@panorist/core/types';
import { db } from './client.ts';

const SUBSCRIPTION_COLUMNS = `
  status, store, product_id AS "productId", expires_at AS "expiresAt",
  will_renew AS "willRenew", management_url AS "managementUrl"
`;

export async function getSubscription(userId: string): Promise<Subscription | null> {
  const rows = await db()`
    SELECT ${db().unsafe(SUBSCRIPTION_COLUMNS)} FROM subscriptions WHERE user_id = ${userId}
  `;
  return (rows[0] as Subscription | undefined) ?? null;
}

/**
 * Store the subscriber's state and derive `users.plan` from it, atomically.
 * Null = no purchases (never bought, or they were transferred to another
 * account): a mirrored subscription is dropped and its Premium revoked,
 * while a plan set by hand with no subscription behind it is left alone.
 * Returns false when the user doesn't exist.
 */
export async function saveSubscription(
  userId: string,
  subscription: Subscription | null,
): Promise<boolean> {
  if (!subscription) {
    const rows = await db()`
      WITH gone AS (
        DELETE FROM subscriptions WHERE user_id = ${userId} RETURNING user_id
      ), revoked AS (
        UPDATE users SET plan = 'free' WHERE id IN (SELECT user_id FROM gone) RETURNING id
      )
      SELECT EXISTS (SELECT 1 FROM users WHERE id = ${userId}) AS ok,
             (SELECT count(*) FROM revoked) AS revoked
    `;
    return (rows[0] as { ok: boolean } | undefined)?.ok ?? false;
  }
  const plan = subscription.status === 'expired' ? 'free' : 'premium';
  const s = subscription;
  const [, updated] = await db().transaction((sql) => [
    sql`
      INSERT INTO subscriptions (user_id, status, store, product_id, expires_at, will_renew, management_url)
      SELECT id, ${s.status}, ${s.store}, ${s.productId}, ${s.expiresAt?.toISOString() ?? null},
             ${s.willRenew}, ${s.managementUrl}
      FROM users WHERE id = ${userId}
      ON CONFLICT (user_id) DO UPDATE SET
        status = EXCLUDED.status, store = EXCLUDED.store, product_id = EXCLUDED.product_id,
        expires_at = EXCLUDED.expires_at, will_renew = EXCLUDED.will_renew,
        management_url = EXCLUDED.management_url, synced_at = now()
    `,
    sql`UPDATE users SET plan = ${plan} WHERE id = ${userId} RETURNING id`,
  ]);
  return (updated?.length ?? 0) > 0;
}

/**
 * Users whose mirrored Premium should have lapsed (missed or late webhook)
 * or hasn't been checked in a while, oldest sync first.
 */
export async function getSubscriptionsToReconcile(limit: number): Promise<string[]> {
  const rows = await db()`
    SELECT user_id FROM subscriptions
    WHERE status <> 'expired'
      AND (expires_at < now() OR synced_at < now() - interval '7 days')
    ORDER BY synced_at
    LIMIT ${limit}
  `;
  return (rows as { user_id: string }[]).map((r) => r.user_id);
}

/** Of the given ids, those that are our users. */
export async function existingUserIds(ids: readonly string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await db()`SELECT id FROM users WHERE id = ANY(${ids}::uuid[])`;
  return (rows as { id: string }[]).map((r) => r.id);
}

export async function getBillingProfile(
  userId: string,
): Promise<{ email: string; stripeCustomerId: string | null } | null> {
  const rows = await db()`
    SELECT email, stripe_customer_id AS "stripeCustomerId" FROM users WHERE id = ${userId}
  `;
  return (rows[0] as { email: string; stripeCustomerId: string | null } | undefined) ?? null;
}

/**
 * Remember the user's Stripe customer; the first writer wins. Returns the
 * stored id (another request's, if it won a race).
 */
export async function setStripeCustomerId(userId: string, customerId: string): Promise<string> {
  const rows = await db()`
    UPDATE users SET stripe_customer_id = COALESCE(stripe_customer_id, ${customerId})
    WHERE id = ${userId}
    RETURNING stripe_customer_id AS id
  `;
  return (rows[0] as { id: string }).id;
}

export async function recordBillingEvent(event: {
  id: string;
  source: 'revenuecat' | 'stripe';
  type: string;
  userId: string | null;
  payload: unknown;
}): Promise<void> {
  await db()`
    INSERT INTO billing_events (id, source, type, user_id, payload)
    VALUES (${event.id}, ${event.source}, ${event.type}, ${event.userId},
            ${JSON.stringify(event.payload)}::jsonb)
    ON CONFLICT (source, id) DO NOTHING
  `;
}
