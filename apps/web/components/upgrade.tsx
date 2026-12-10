/** Paywall prompt: why a Premium feature is locked, with a link to /pricing. */

import { ButtonLink } from './ui.tsx';

export function UpgradePrompt({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-xl border border-accent/40 bg-accent-soft px-4 py-4 ${className}`}>
      <p className="text-sm text-ink">{children}</p>
      <ButtonLink href="/pricing" className="mt-3">
        See Premium
      </ButtonLink>
    </div>
  );
}
