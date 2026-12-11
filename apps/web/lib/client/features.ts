/**
 * The caller's plan and AI features, fetched once per page load and shared
 * by every component. Until it loads (or if it fails) everything AI stays
 * hidden, so the basic app is unchanged.
 */

import { useEffect, useState } from 'react';

import type { FeatureKey } from '@panorist/core/features';
import type { FeaturesWire } from '@panorist/core/types';
import { api } from './api.ts';

let pending: Promise<FeaturesWire | null> | null = null;
const listeners = new Set<(value: FeaturesWire | null) => void>();

function loadFeatures(): Promise<FeaturesWire | null> {
  pending ??= api.getFeatures().catch((err: unknown) => {
    console.error('[features] load failed', err);
    pending = null;
    return null;
  });
  return pending;
}

/** Replace the shared copy (e.g. after a purchase) and re-render every user. */
export function setFeatures(value: FeaturesWire): void {
  pending = Promise.resolve(value);
  for (const listener of listeners) listener(value);
}

export function useFeatures(): {
  has: (key: FeatureKey) => boolean;
  loaded: boolean;
  features: FeaturesWire | null;
} {
  const [features, setLocal] = useState<FeaturesWire | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const listener = (value: FeaturesWire | null) => {
      if (cancelled) return;
      setLocal(value);
      setLoaded(true);
    };
    listeners.add(listener);
    void loadFeatures().then(listener);
    return () => {
      cancelled = true;
      listeners.delete(listener);
    };
  }, []);
  return { has: (key) => features?.features.includes(key) ?? false, loaded, features };
}
