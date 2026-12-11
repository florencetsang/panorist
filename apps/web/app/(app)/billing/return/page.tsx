import { BillingReturn } from '../../../../components/billing-return.tsx';

export const metadata = { title: 'Welcome to Premium' };

/** Stripe Checkout's success URL: links the purchase, then confirms. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { session_id: sessionId } = await searchParams;
  return <BillingReturn sessionId={typeof sessionId === 'string' ? sessionId : null} />;
}
