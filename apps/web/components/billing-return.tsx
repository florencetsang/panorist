'use client';

/**
 * After Stripe Checkout: link the session to this account and refresh the
 * plan. The webhook usually gets there first; a few retries cover the lag.
 */

import { useEffect, useState } from 'react';

import { api } from '../lib/client/api.ts';
import { setFeatures } from '../lib/client/features.ts';
import { ButtonLink, Notice, Spinner } from './ui.tsx';

const ATTEMPTS = 4;
const DELAY_MS = 2000;

type Status = 'syncing' | 'premium' | 'pending' | 'error';

export function BillingReturn({ sessionId }: { sessionId: string | null }) {
  const [status, setStatus] = useState<Status>('syncing');

  useEffect(() => {
    let cancelled = false;
    async function run() {
      for (let attempt = 0; attempt < ATTEMPTS && !cancelled; attempt++) {
        if (attempt > 0) await new Promise((r) => setTimeout(r, DELAY_MS));
        try {
          const features = await api.syncBilling(sessionId ?? undefined);
          if (cancelled) return;
          setFeatures(features);
          if (features.plan === 'premium') return setStatus('premium');
        } catch (err) {
          console.error('[billing] sync failed', err);
          if (attempt === ATTEMPTS - 1 && !cancelled) return setStatus('error');
        }
      }
      if (!cancelled) setStatus('pending');
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  return (
    <section className="py-10 text-center">
      {status === 'syncing' && (
        <p className="inline-flex items-center gap-2 text-ink-muted" role="status">
          <Spinner /> Confirming your subscription…
        </p>
      )}
      {status === 'premium' && (
        <>
          <p className="eyebrow text-accent">Welcome to Premium</p>
          <h1 className="mt-3 font-serif text-4xl font-medium tracking-tight">You’re all set</h1>
          <p className="mt-3 text-ink-muted">
            Add more topics to your briefings, and explain anything you read.
          </p>
          <div className="mt-8 flex justify-center gap-2">
            <ButtonLink href="/preferences">Choose topics</ButtonLink>
            <ButtonLink href="/" variant="secondary">
              Back to briefings
            </ButtonLink>
          </div>
        </>
      )}
      {(status === 'pending' || status === 'error') && (
        <div className="mx-auto max-w-md space-y-4 text-left">
          <Notice tone={status === 'error' ? 'danger' : 'info'}>
            {status === 'error'
              ? 'We couldn’t confirm your subscription yet. If you completed payment, Premium will appear within a few minutes.'
              : 'Your payment is still being confirmed. Premium will appear within a few minutes — no need to pay again.'}
          </Notice>
          <ButtonLink href="/" variant="secondary">
            Back to briefings
          </ButtonLink>
        </div>
      )}
    </section>
  );
}
