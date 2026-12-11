/** Display helpers for plans and subscriptions, shared by web and mobile. */

import { CATEGORY_SLUGS } from './categories.ts';
import {
  PLAN_LIMITS,
  PREMIUM_PRICES,
  PREMIUM_TRIAL_DAYS,
  type BillingInterval,
} from './features.ts';
import type { SubscriptionWire } from './types.ts';

/** e.g. `HK$38`; whole amounts drop the cents. */
export function formatPrice(minor: number, currency: keyof typeof PREMIUM_PRICES = 'HKD'): string {
  const amount = minor / 100;
  const digits = Number.isInteger(amount) ? 0 : 2;
  const symbol = currency === 'HKD' ? 'HK$' : `${currency} `;
  return `${symbol}${amount.toFixed(digits)}`;
}

export function premiumPriceLabel(interval: BillingInterval): string {
  const price = formatPrice(PREMIUM_PRICES.HKD[interval]);
  return interval === 'monthly' ? `${price} / month` : `${price} / year`;
}

/** Whole-percent saving of yearly over twelve monthly payments. */
export function yearlySavingPercent(): number {
  const { monthly, yearly } = PREMIUM_PRICES.HKD;
  return Math.round((1 - yearly / (monthly * 12)) * 100);
}

export const TRIAL_LABEL = `${PREMIUM_TRIAL_DAYS}-day free trial`;

const free = PLAN_LIMITS.free;
const all = CATEGORY_SLUGS.length;

/** Rows for a Free vs Premium comparison. */
export const PLAN_COMPARISON: readonly { label: string; free: string; premium: string }[] = [
  {
    label: 'Daily briefing topics',
    free: `Up to ${free.maxDailyCategories}`,
    premium: `All ${all}`,
  },
  {
    label: 'Weekly briefing topics',
    free: `Up to ${free.maxWeeklyCategories}`,
    premium: `All ${all}`,
  },
  {
    label: 'Explain highlighted events and terms',
    free: `${free.dailyInsightOpens} a day`,
    premium: 'Unlimited',
  },
  { label: 'Explain any text you select', free: '—', premium: 'Included' },
  {
    label: 'Briefing archive',
    free: `Last ${free.historyDays} days`,
    premium: 'Everything',
  },
  {
    label: 'Library of explanations',
    free: `Latest ${free.libraryMax}`,
    premium: 'Everything, with stars',
  },
];

const STORE_LABEL: Record<string, string> = {
  app_store: 'the App Store',
  mac_app_store: 'the App Store',
  play_store: 'Google Play',
  stripe: 'the web',
  promotional: 'a promotion',
};

export function storeLabel(store: string | null): string | null {
  return store ? (STORE_LABEL[store] ?? null) : null;
}

/** One line describing the subscription's state, e.g. "Renews 3 Jul 2026". */
export function subscriptionSummary(sub: SubscriptionWire, locale?: string): string {
  const date = sub.expiresAt
    ? new Date(sub.expiresAt).toLocaleDateString(locale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : null;
  switch (sub.status) {
    case 'trialing':
      return date
        ? sub.willRenew
          ? `Free trial — billing starts ${date}`
          : `Free trial ends ${date}`
        : 'Free trial';
    case 'active':
      return date ? `Renews ${date}` : 'Active';
    case 'grace':
      return 'Payment problem — update your payment method to keep Premium';
    case 'canceled':
      return date ? `Cancelled — Premium until ${date}` : 'Cancelled';
    case 'expired':
      return date ? `Ended ${date}` : 'Ended';
  }
}
