'use client';

/** Preferences → Plan: what the reader has, and where to manage it. */

import { useState } from 'react';

import { storeLabel, subscriptionSummary } from '@panorist/core/billing';
import { api } from '../lib/client/api.ts';
import { useFeatures } from '../lib/client/features.ts';
import { Button, ButtonLink, Notice, Skeleton } from './ui.tsx';

export function BillingSection() {
  const { features, loaded } = useFeatures();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  if (loaded && !features) return null;

  async function openPortal() {
    setBusy(true);
    setError(false);
    try {
      location.assign((await api.openBillingPortal()).url);
    } catch (err) {
      console.error('[billing] portal failed', err);
      setError(true);
      setBusy(false);
    }
  }

  const sub = features?.subscription ?? null;
  const premium = features?.plan === 'premium';
  const store = sub?.store ?? null;

  return (
    <section id="billing" className="mt-16 border-t border-ink pt-6">
      <h2 className="font-serif text-2xl font-medium">Plan</h2>
      {!features ? (
        <Skeleton className="mt-3 h-5 w-64" />
      ) : (
        <>
          <p className="mt-1 text-ink-muted">
            <span className="font-medium text-ink">{premium ? 'Premium' : 'Free'}</span>
            {sub && ` · ${subscriptionSummary(sub)}`}
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {!premium && <ButtonLink href="/pricing">Upgrade to Premium</ButtonLink>}
            {premium && store === 'stripe' && (
              <Button variant="secondary" busy={busy} onClick={openPortal}>
                Manage subscription
              </Button>
            )}
            {premium && store !== 'stripe' && store !== 'promotional' && (
              <p className="text-sm text-ink-muted">
                {sub?.managementUrl ? (
                  <a
                    href={sub.managementUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="underline underline-offset-2 hover:text-ink"
                  >
                    Manage your subscription
                  </a>
                ) : (
                  'Manage your subscription'
                )}{' '}
                in {storeLabel(store) ?? 'the store you bought it from'}.
              </p>
            )}
          </div>
          {error && <Notice className="mt-4">We couldn’t open billing settings. Try again.</Notice>}
        </>
      )}
    </section>
  );
}
