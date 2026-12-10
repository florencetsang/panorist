/**
 * AI feature entitlements. A feature is available to a user when it is
 * switched on globally (server env kill switch) AND their plan includes it.
 * The server enforces this; apps only hide what the server says is off.
 */

export const FEATURE_KEYS = [
  /** "All I need to know" on highlighted events. */
  'event_insights',
  /** "Tell me more" on highlighted terms. */
  'term_insights',
  /** Explain any text the reader selects (classified into an event or a term). */
  'free_select',
  /** Saved and starred insights. */
  'insight_library',
] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];

export const PLANS = ['free', 'premium'] as const;

export type Plan = (typeof PLANS)[number];

/** Free select is Premium-only; the free library is capped by PLAN_LIMITS. */
export const PLAN_FEATURES: Record<Plan, readonly FeatureKey[]> = {
  free: ['event_insights', 'term_insights', 'insight_library'],
  premium: FEATURE_KEYS,
};

export interface PlanLimits {
  /** Uncached AI calls (new explanations and selection lookups) per Hong Kong day. Cache hits are free. */
  dailyAiCalls: number;
  /**
   * Distinct explanations a reader may open per Hong Kong day, cached or not;
   * re-opening the same one that day is free. Null = unlimited.
   */
  dailyInsightOpens: number | null;
  /** Most categories in the daily list. */
  maxDailyCategories: number;
  /** Most categories in the weekly list. */
  maxWeeklyCategories: number;
  /** Briefings older than this many days are hidden (never deleted). Null = full history. */
  historyDays: number | null;
  /** Only the newest this many library entries are visible. Null = all. */
  libraryMax: number | null;
  /** Whether library entries can be starred. */
  libraryStars: boolean;
}

export const PLAN_LIMITS: Record<Plan, PlanLimits> = {
  free: {
    dailyAiCalls: 30,
    dailyInsightOpens: 5,
    maxDailyCategories: 3,
    maxWeeklyCategories: 1,
    historyDays: 14,
    libraryMax: 20,
    libraryStars: false,
  },
  premium: {
    dailyAiCalls: 300,
    dailyInsightOpens: null,
    maxDailyCategories: 8,
    maxWeeklyCategories: 8,
    historyDays: null,
    libraryMax: null,
    libraryStars: true,
  },
};

/**
 * Machine-readable reasons on 403/429 responses, so apps can show the
 * paywall (`upgrade_required`, `quota_reached`) or a plain "try tomorrow"
 * (`ai_limit_reached`).
 */
export type EntitlementErrorCode = 'upgrade_required' | 'quota_reached' | 'ai_limit_reached';

/** Premium prices, in minor units, per currency. The stores set their own (matching) tiers. */
export const PREMIUM_PRICES = {
  HKD: { monthly: 3800, yearly: 32800 },
} as const;

export type BillingInterval = 'monthly' | 'yearly';

export const PREMIUM_TRIAL_DAYS = 7;

export function isPlan(value: unknown): value is Plan {
  return typeof value === 'string' && (PLANS as readonly string[]).includes(value);
}

/** The features a plan gets, minus those switched off globally. */
export function resolveFeatures(
  plan: Plan,
  globallyEnabled: Readonly<Record<FeatureKey, boolean>>,
): FeatureKey[] {
  return PLAN_FEATURES[plan].filter((key) => globallyEnabled[key]);
}

/**
 * Whether a preferences patch asks for more categories than the plan allows.
 * Only the lists in the patch are checked, so a downgraded reader can still
 * save other changes before trimming their lists.
 */
export function exceedsCategoryLimits(
  patch: { dailyCategories?: readonly unknown[]; weeklyCategories?: readonly unknown[] },
  limits: Pick<PlanLimits, 'maxDailyCategories' | 'maxWeeklyCategories'>,
): boolean {
  return (
    (patch.dailyCategories?.length ?? 0) > limits.maxDailyCategories ||
    (patch.weeklyCategories?.length ?? 0) > limits.maxWeeklyCategories
  );
}
