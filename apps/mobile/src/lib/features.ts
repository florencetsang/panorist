import { useEffect, useState } from 'react';

import type { FeatureKey } from '@panorist/core/features';
import type { FeaturesWire } from '@panorist/core/types';
import { useSession } from '../auth/session.tsx';
import { identify } from './purchases.ts';

const listeners = new Set<(value: FeaturesWire) => void>();

/** Share fresh features (e.g. after a purchase) with every mounted screen. */
export function setFeatures(value: FeaturesWire): void {
  for (const listener of listeners) listener(value);
}

/**
 * The signed-in user's plan and AI features, fetched on mount. Until it loads
 * (or if it fails) everything AI stays hidden, so the basic app is unchanged.
 */
export function useFeatures(): {
  has: (key: FeatureKey) => boolean;
  features: FeaturesWire | null;
} {
  const { api } = useSession();
  const [features, setLocal] = useState<FeaturesWire | null>(null);
  useEffect(() => {
    let cancelled = false;
    const listener = (value: FeaturesWire) => !cancelled && setLocal(value);
    listeners.add(listener);
    api.getFeatures().then(
      (value) => {
        if (cancelled) return;
        setLocal(value);
        void identify(value.appUserId);
      },
      (err) => console.warn('[features] load failed', err),
    );
    return () => {
      cancelled = true;
      listeners.delete(listener);
    };
  }, [api]);
  return { has: (key) => features?.features.includes(key) ?? false, features };
}
