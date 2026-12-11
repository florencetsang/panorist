'use client';

/** Free vs Premium, with web checkout (Stripe, via the server). */

import { useState } from 'react';

import {
  PLAN_COMPARISON,
  TRIAL_LABEL,
  premiumPriceLabel,
  yearlySavingPercent,
} from '@panorist/core/billing';
import type { BillingInterval } from '@panorist/core/features';
import { ApiError, api } from '../lib/client/api.ts';
import { useFeatures } from '../lib/client/features.ts';
import { Button, ButtonLink, Notice, Skeleton } from './ui.tsx';

export function Pricing() {
  const { features, loaded } = useFeatures();
  const [busy, setBusy] = useState<BillingInterval | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function checkout(interval: BillingInterval) {
    setBusy(interval);
    setError(null);
    try {
      const { url } = await api.startCheckout(interval);
      location.assign(url);
    } catch (err) {
      console.error('[pricing] checkout failed', err);
      setError(
        err instanceof ApiError && err.status === 409
          ? 'You already have Premium. Refresh the page to see it.'
          : 'We couldn’t start checkout. Please try again.',
      );
      setBusy(null);
    }
  }

  const premium = features?.plan === 'premium';

  return (
    <section>
      <header className="border-b border-ink pb-6">
        <p className="eyebrow text-accent">Panorist Premium</p>
        <h1 className="mt-3 font-serif text-4xl leading-tight font-medium tracking-tight sm:text-5xl">
          Every beat, fully explained
        </h1>
        <p className="mt-3 max-w-xl text-lg text-ink-muted">
          Follow every topic, ask about anything you read, and keep your whole archive.
        </p>
      </header>

      <table className="mt-8 w-full text-left text-[15px]">
        <thead>
          <tr className="border-b border-rule text-sm text-ink-faint">
            <th className="py-3 font-normal">
              <span className="sr-only">Feature</span>
            </th>
            <th className="py-3 font-normal">Free</th>
            <th className="py-3 font-medium text-accent">Premium</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-rule">
          {PLAN_COMPARISON.map((row) => (
            <tr key={row.label}>
              <th scope="row" className="py-3 pr-4 font-normal text-ink">
                {row.label}
              </th>
              <td className="py-3 pr-4 text-ink-muted">{row.free}</td>
              <td className="py-3 font-medium text-ink">{row.premium}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-10">
        {!loaded ? (
          <Skeleton className="h-28 w-full" />
        ) : premium ? (
          <div className="space-y-4">
            <Notice tone="info">You’re on Premium. Thanks for supporting Panorist.</Notice>
            <ButtonLink href="/preferences#billing" variant="secondary">
              Manage subscription
            </ButtonLink>
          </div>
        ) : !features?.billing.webCheckout ? (
          <Notice tone="info">
            Subscribe from the Panorist app on iPhone or Android. Premium then works here too.
          </Notice>
        ) : (
          <div className="space-y-4">
            {features.billing.trialEligible && (
              <p className="font-medium text-accent">
                Start with a {TRIAL_LABEL}. Cancel any time before it ends and you won’t be charged.
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <PlanButton
                title="Yearly"
                price={premiumPriceLabel('yearly')}
                note={`Save ${yearlySavingPercent()}%`}
                busy={busy === 'yearly'}
                disabled={busy !== null}
                onClick={() => checkout('yearly')}
              />
              <PlanButton
                title="Monthly"
                price={premiumPriceLabel('monthly')}
                busy={busy === 'monthly'}
                disabled={busy !== null}
                onClick={() => checkout('monthly')}
              />
            </div>
            {error && <Notice>{error}</Notice>}
            <p className="text-sm text-ink-faint">
              Payments are handled securely by Stripe. Subscriptions renew automatically until
              cancelled; manage or cancel any time from Preferences.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

function PlanButton({
  title,
  price,
  note,
  busy,
  disabled,
  onClick,
}: {
  title: string;
  price: string;
  note?: string;
  busy: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <div className="rounded-2xl border border-rule bg-surface p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-serif text-xl font-medium">{title}</h2>
        {note && <span className="text-sm font-medium text-accent">{note}</span>}
      </div>
      <p className="mt-1 text-ink-muted">{price}</p>
      <Button className="mt-4 w-full" busy={busy} disabled={disabled} onClick={onClick}>
        Choose {title.toLowerCase()}
      </Button>
    </div>
  );
}
