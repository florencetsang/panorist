/**
 * POST /api/billing/checkout  body {interval: 'monthly' | 'yearly'} — a
 * Stripe Checkout URL for Premium (web only; the apps use store purchases).
 * 200 {url} · 409 already Premium · 503 web billing not configured.
 */

import { requireUser } from '../../../../lib/server/auth/require-user.ts';
import { createCheckout } from '../../../../lib/server/billing/service.ts';
import { jsonError, readJsonObject } from '../../../../lib/server/http.ts';
import { returnOrigin } from '../../../../lib/server/billing/origin.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  const user = await requireUser(request);
  if (user instanceof Response) return user;

  const body = await readJsonObject(request);
  const interval = body?.interval;
  if (interval !== 'monthly' && interval !== 'yearly') {
    return jsonError(400, "interval must be 'monthly' or 'yearly'");
  }

  try {
    const result = await createCheckout(user.id, interval, returnOrigin(request));
    switch (result.status) {
      case 'ok':
        return Response.json({ url: result.url });
      case 'already-premium':
        return jsonError(409, 'already on Premium');
      case 'unconfigured':
        return jsonError(503, 'web billing is not available');
      case 'no-user':
        return jsonError(404, 'user not found');
    }
  } catch (err) {
    console.error('[api/billing/checkout] failed', err);
    return jsonError(502, 'could not start checkout');
  }
}
