/**
 * POST /api/webhooks/revenuecat — RevenueCat subscription events (every
 * store). Authenticated by the `Authorization` header configured in
 * RevenueCat (REVENUECAT_WEBHOOK_AUTH). The payload only says *who* changed:
 * each affected user is re-fetched from RevenueCat, so replays and
 * out-of-order delivery are harmless. A 5xx makes RevenueCat retry.
 */

import { refreshUsers } from '../../../../lib/server/billing/service.ts';
import { eventUserIds } from '../../../../lib/server/billing/revenuecat.ts';
import { secretsMatch } from '../../../../lib/server/cron-secret.ts';
import { existingUserIds, recordBillingEvent } from '../../../../lib/server/db/billing.ts';
import { env } from '../../../../lib/server/env.ts';
import { jsonError, readJsonObject } from '../../../../lib/server/http.ts';
import { isPlainObject, isUuid } from '@panorist/core/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  const expected = env.revenueCatWebhookAuth();
  if (!expected) {
    console.error('[webhooks/revenuecat] REVENUECAT_WEBHOOK_AUTH is not set — refusing');
    return jsonError(500, 'server misconfigured');
  }
  const provided = request.headers.get('authorization');
  if (provided === null || !secretsMatch(provided, expected)) return jsonError(401, 'unauthorized');

  const body = await readJsonObject(request);
  const event = body && isPlainObject(body.event) ? body.event : null;
  if (!event || typeof event.id !== 'string') return jsonError(400, 'expected {event: {id, …}}');

  try {
    const userIds = await existingUserIds(eventUserIds(event, isUuid));
    const refreshed = await refreshUsers(userIds);
    await recordBillingEvent({
      id: event.id,
      source: 'revenuecat',
      type: typeof event.type === 'string' ? event.type : 'unknown',
      userId: userIds[0] ?? null,
      payload: event,
    });
    // Ask for a retry when a known user couldn't be refreshed.
    if (refreshed < userIds.length) return jsonError(502, 'refresh failed');
    return Response.json({ ok: true });
  } catch (err) {
    console.error('[webhooks/revenuecat] failed', err);
    return jsonError(500, 'internal error');
  }
}
