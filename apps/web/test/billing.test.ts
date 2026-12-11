import { describe, expect, it } from 'vitest';

import { isUuid } from '@panorist/core/validation';
import { eventUserIds, parseSubscriber } from '../lib/server/billing/revenuecat.ts';

const NOW = new Date('2026-06-01T00:00:00Z');
const FUTURE = '2026-07-01T00:00:00Z';
const PAST = '2026-05-01T00:00:00Z';

function subscriber(
  product: Record<string, unknown>,
  entitlement: Record<string, unknown> | null = {
    product_identifier: 'monthly',
    expires_date: FUTURE,
  },
) {
  return {
    subscriber: {
      management_url: 'https://apps.apple.com/account/subscriptions',
      entitlements: entitlement ? { premium: entitlement } : {},
      subscriptions: { monthly: { store: 'app_store', period_type: 'normal', ...product } },
    },
  };
}

describe('parseSubscriber', () => {
  it('maps an active subscription', () => {
    expect(parseSubscriber(subscriber({ expires_date: FUTURE }), 'premium', NOW)).toEqual({
      status: 'active',
      store: 'app_store',
      productId: 'monthly',
      expiresAt: new Date(FUTURE),
      willRenew: true,
      managementUrl: 'https://apps.apple.com/account/subscriptions',
    });
  });

  it('distinguishes trial, cancelled-but-paid and billing-issue grace', () => {
    const status = (product: Record<string, unknown>) =>
      parseSubscriber(subscriber(product), 'premium', NOW)?.status;
    expect(status({ period_type: 'trial' })).toBe('trialing');
    expect(status({ unsubscribe_detected_at: PAST })).toBe('canceled');
    expect(status({ billing_issues_detected_at: PAST })).toBe('grace');
    expect(
      parseSubscriber(subscriber({ unsubscribe_detected_at: PAST }), 'premium', NOW)?.willRenew,
    ).toBe(false);
  });

  it('keeps Premium through a grace period after the paid period ended', () => {
    const result = parseSubscriber(
      subscriber(
        { billing_issues_detected_at: PAST },
        { product_identifier: 'monthly', expires_date: PAST, grace_period_expires_date: FUTURE },
      ),
      'premium',
      NOW,
    );
    expect(result?.status).toBe('grace');
    expect(result?.expiresAt).toEqual(new Date(FUTURE));
  });

  it('marks a lapsed entitlement, or a purchase without one, expired', () => {
    expect(
      parseSubscriber(
        subscriber({}, { product_identifier: 'monthly', expires_date: PAST }),
        'premium',
        NOW,
      )?.status,
    ).toBe('expired');
    expect(parseSubscriber(subscriber({ expires_date: PAST }, null), 'premium', NOW)).toMatchObject(
      {
        status: 'expired',
        productId: 'monthly',
        willRenew: false,
      },
    );
  });

  it('treats a null entitlement expiry as a lifetime grant', () => {
    const result = parseSubscriber(
      subscriber({}, { product_identifier: 'monthly', expires_date: null }),
      'premium',
      NOW,
    );
    expect(result).toMatchObject({ status: 'active', expiresAt: null });
  });

  it('is null for someone who never bought anything', () => {
    expect(
      parseSubscriber({ subscriber: { entitlements: {}, subscriptions: {} } }, 'premium', NOW),
    ).toBeNull();
    expect(parseSubscriber('garbage', 'premium', NOW)).toBeNull();
  });
});

describe('eventUserIds', () => {
  const a = '11111111-1111-4111-8111-111111111111';
  const b = '22222222-2222-4222-8222-222222222222';

  it('collects our user ids from every field, ignoring anonymous ids', () => {
    expect(
      eventUserIds(
        {
          app_user_id: a,
          original_app_user_id: '$RCAnonymousID:abc',
          aliases: [a, '$RCAnonymousID:abc'],
          transferred_to: [b],
        },
        isUuid,
      ),
    ).toEqual([a, b]);
  });
});
