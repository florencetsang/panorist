-- Freemium billing. RevenueCat is the source of truth for purchases on every
-- platform (App Store, Play Store, Stripe on the web); `subscriptions` mirrors
-- the subscriber's Premium entitlement and `users.plan` is derived from it.
-- See ARCHITECTURE.md "Billing".

-- The Stripe customer for web checkout, created on first checkout.
ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_customer_id text UNIQUE;

-- One row per user who has ever had a Premium purchase (any store). No row =
-- never subscribed, which also makes them eligible for the web free trial.
CREATE TABLE IF NOT EXISTS subscriptions (
  user_id        uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  status         text NOT NULL
    CHECK (status IN ('trialing', 'active', 'grace', 'canceled', 'expired')),
  store          text,
  product_id     text,
  -- Null = no expiry (lifetime or promotional grant without an end).
  expires_at     timestamptz,
  will_renew     boolean NOT NULL DEFAULT false,
  management_url text,
  synced_at      timestamptz NOT NULL DEFAULT now()
);

-- The daily reconcile looks for entitlements that should have lapsed.
CREATE INDEX IF NOT EXISTS subscriptions_expires_idx
  ON subscriptions (expires_at) WHERE status <> 'expired';

-- Audit log of billing webhooks (RevenueCat, Stripe). Processing is
-- state-based (re-fetch the subscriber), so replays are harmless.
CREATE TABLE IF NOT EXISTS billing_events (
  id          text NOT NULL,
  source      text NOT NULL CHECK (source IN ('revenuecat', 'stripe')),
  type        text NOT NULL,
  user_id     uuid,
  payload     jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source, id)
);

-- Distinct explanations each user opened per Hong Kong day (free plan's
-- dailyInsightOpens). Re-opening the same one that day is free. Safe to prune.
CREATE TABLE IF NOT EXISTS insight_opens (
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day           date NOT NULL,
  kind          text NOT NULL,
  canonical_key text NOT NULL,
  PRIMARY KEY (user_id, day, kind, canonical_key)
);

CREATE INDEX IF NOT EXISTS insight_opens_day_idx ON insight_opens (day);
