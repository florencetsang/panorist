'use client';

/** What to follow, and when to deliver it. */

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { CATEGORY_LABELS, CATEGORY_SLUGS, type CategorySlug } from '@panorist/core/categories';
import { DELIVERY_LABEL } from '@panorist/core/delivery';
import type { PreferencesPatch, UserWithPreferencesWire } from '@panorist/core/types';
import { needsUpgrade } from '@panorist/core/api';
import { api } from '../lib/client/api.ts';
import { useFeatures } from '../lib/client/features.ts';
import { Button, Notice, Skeleton } from './ui.tsx';
import { UpgradePrompt } from './upgrade.tsx';

interface Draft {
  dailyCategories: CategorySlug[];
  weeklyCategories: CategorySlug[];
}

const toDraft = (p: UserWithPreferencesWire): Draft => ({
  dailyCategories: p.dailyCategories,
  weeklyCategories: p.weeklyCategories,
});

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

function diff(saved: Draft, draft: Draft): PreferencesPatch {
  const patch: PreferencesPatch = {};
  if (!sameSet(saved.dailyCategories, draft.dailyCategories))
    patch.dailyCategories = draft.dailyCategories;
  if (!sameSet(saved.weeklyCategories, draft.weeklyCategories))
    patch.weeklyCategories = draft.weeklyCategories;
  return patch;
}

type Status = 'idle' | 'saving' | 'saved' | 'error' | 'upgrade';

export function PreferencesForm() {
  const [saved, setSaved] = useState<Draft | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const { features } = useFeatures();
  // Until the plan loads, don't cap: the server enforces it on save anyway.
  const limits = features?.limits ?? null;
  const premium = features?.plan === 'premium';

  useEffect(() => {
    api.getPreferences().then(
      (p) => {
        setSaved(toDraft(p));
        setDraft(toDraft(p));
      },
      (err) => {
        console.error('[preferences] load failed', err);
        setLoadError(true);
      },
    );
  }, []);

  if (loadError) return <Notice>We couldn’t load your preferences. Refresh to try again.</Notice>;
  if (!draft || !saved) return <PreferencesSkeleton />;

  const patch = diff(saved, draft);
  const dirty = Object.keys(patch).length > 0;
  const paused = draft.dailyCategories.length === 0 && draft.weeklyCategories.length === 0;
  const maxDaily = limits?.maxDailyCategories ?? null;
  const maxWeekly = limits?.maxWeeklyCategories ?? null;
  // Lists saved on Premium are kept after a downgrade; only the first ones are delivered.
  const overCap =
    (maxDaily !== null && saved.dailyCategories.length > maxDaily) ||
    (maxWeekly !== null && saved.weeklyCategories.length > maxWeekly);

  function update(next: Partial<Draft>) {
    setDraft((d) => (d ? { ...d, ...next } : d));
    setStatus('idle');
  }

  function toggle(list: 'dailyCategories' | 'weeklyCategories', slug: CategorySlug) {
    const current = draft![list];
    const next = current.includes(slug) ? current.filter((s) => s !== slug) : [...current, slug];
    // Keep the canonical order so diffs and reports are stable.
    update({ [list]: CATEGORY_SLUGS.filter((s) => next.includes(s)) });
  }

  async function save() {
    setStatus('saving');
    try {
      const updated = toDraft(await api.updatePreferences(patch));
      setSaved(updated);
      setDraft(updated);
      setStatus('saved');
    } catch (err) {
      console.error('[preferences] save failed', err);
      setStatus(needsUpgrade(err) ? 'upgrade' : 'error');
    }
  }

  return (
    <div>
      <header>
        <p className="eyebrow text-accent">Preferences</p>
        <h1 className="mt-3 font-serif text-4xl leading-tight font-medium tracking-tight sm:text-5xl">
          Your beats
        </h1>
        <p className="mt-3 max-w-xl text-lg text-ink-muted">
          Choose the topics for each edition. A topic can appear in both: the daily covers the last
          day, the weekly the last seven.
        </p>
      </header>

      {overCap && !premium && maxDaily !== null && maxWeekly !== null && (
        <UpgradePrompt className="mt-8">
          You follow more topics than the Free plan includes, so only your first {maxDaily} daily
          and {maxWeekly} weekly {maxWeekly === 1 ? 'topic is' : 'topics are'} delivered. Remove
          some, or keep them all with Premium.
        </UpgradePrompt>
      )}

      <Section
        title="The Daily"
        description="Every morning, the last day’s news."
        count={draft.dailyCategories.length}
      >
        <CategoryPicker
          name="daily"
          selected={draft.dailyCategories}
          max={premium ? null : maxDaily}
          onToggle={(s) => toggle('dailyCategories', s)}
        />
      </Section>

      <Section
        title="The Weekly"
        description="Mondays, the stories that shaped the week."
        count={draft.weeklyCategories.length}
      >
        <CategoryPicker
          name="weekly"
          selected={draft.weeklyCategories}
          max={premium ? null : maxWeekly}
          onToggle={(s) => toggle('weeklyCategories', s)}
        />
      </Section>

      <Section title="Delivery" description={`Both editions arrive at ${DELIVERY_LABEL}.`} />

      <div className="sticky bottom-0 -mx-5 mt-10 border-t border-rule bg-paper/90 px-5 py-4 backdrop-blur sm:-mx-8 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="text-sm text-ink-muted">
            {status === 'saved'
              ? 'Saved. Changes apply from the next delivery.'
              : status === 'error'
                ? 'Couldn’t save. Try again.'
                : status === 'upgrade'
                  ? 'That’s more topics than your plan includes.'
                  : paused
                    ? 'No topics selected — deliveries are paused.'
                    : dirty
                      ? 'You have unsaved changes.'
                      : `Next editions at ${DELIVERY_LABEL}.`}
          </p>
          <div className="flex gap-2">
            {dirty && (
              <Button variant="ghost" onClick={() => update(saved)}>
                Discard
              </Button>
            )}
            <Button onClick={save} disabled={!dirty} busy={status === 'saving'}>
              Save changes
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Section({
  title,
  description,
  count,
  children,
}: {
  title: string;
  description: string;
  count?: number;
  children?: React.ReactNode;
}) {
  return (
    <section className="mt-12 border-t border-ink pt-6">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="font-serif text-2xl font-medium">{title}</h2>
        {count !== undefined && (
          <span className="text-sm text-ink-faint">
            {count === 0 ? 'Off' : `${count} ${count === 1 ? 'topic' : 'topics'}`}
          </span>
        )}
      </div>
      <p className="mt-1 text-ink-muted">{description}</p>
      {children && <div className="mt-5">{children}</div>}
    </section>
  );
}

/** `max`: the plan's cap; unselected topics lock once it's reached. Null = no cap. */
function CategoryPicker({
  name,
  selected,
  max,
  onToggle,
}: {
  name: string;
  selected: readonly CategorySlug[];
  max: number | null;
  onToggle: (slug: CategorySlug) => void;
}) {
  const full = max !== null && selected.length >= max;
  return (
    <fieldset>
      <legend className="sr-only">{name} topics</legend>
      <div className="flex flex-wrap gap-2">
        {CATEGORY_SLUGS.map((slug) => {
          const on = selected.includes(slug);
          const locked = !on && full;
          return (
            <label
              key={slug}
              className={`rounded-full border px-4 py-2 text-[15px] transition select-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent ${
                on
                  ? 'cursor-pointer border-ink bg-ink text-paper'
                  : locked
                    ? 'cursor-not-allowed border-rule bg-surface text-ink-faint'
                    : 'cursor-pointer border-rule bg-surface text-ink-muted hover:border-ink/40 hover:text-ink'
              }`}
            >
              <input
                type="checkbox"
                name={`${name}-${slug}`}
                checked={on}
                disabled={locked}
                onChange={() => onToggle(slug)}
                className="sr-only"
              />
              {on && <span aria-hidden>✓ </span>}
              {CATEGORY_LABELS[slug]}
            </label>
          );
        })}
      </div>
      {full && (
        <p className="mt-3 text-sm text-ink-faint">
          The Free plan includes {max} {max === 1 ? 'topic' : 'topics'} here.{' '}
          <Link href="/pricing" className="text-ink-muted underline underline-offset-2">
            Premium
          </Link>{' '}
          includes them all.
        </p>
      )}
    </fieldset>
  );
}

function PreferencesSkeleton() {
  return (
    <div aria-label="Loading preferences">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="mt-4 h-12 w-64" />
      <Skeleton className="mt-4 h-5 w-full max-w-xl" />
      {[0, 1].map((n) => (
        <div key={n} className="mt-12 border-t border-rule pt-6">
          <Skeleton className="h-7 w-40" />
          <div className="mt-5 flex flex-wrap gap-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-10 w-28 rounded-full" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
