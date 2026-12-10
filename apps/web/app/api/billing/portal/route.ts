/**
 * POST /api/billing/portal — the Stripe Customer Portal URL for a reader who
 * subscribed on the web (cancel, change card, invoices). 404 when they have
 * no Stripe customer (store subscribers manage it in the store).
 */

import { requireUser } from '../../../../lib/server/auth/require-user.ts';
import { createPortal } from '../../../../lib/server/billing/service.ts';
import { jsonError } from '../../../../lib/server/http.ts';
import { returnOrigin } from '../../../../lib/server/billing/origin.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  const user = await requireUser(request);
  if (user instanceof Response) return user;

  try {
    const url = await createPortal(user.id, returnOrigin(request));
    return url ? Response.json({ url }) : jsonError(404, 'no web subscription');
  } catch (err) {
    console.error('[api/billing/portal] failed', err);
    return jsonError(502, 'could not open the billing portal');
  }
}
