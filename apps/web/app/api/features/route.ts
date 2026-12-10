/**
 * GET /api/features — the caller's plan, the AI features enabled for them
 * (global switch AND plan), the plan's limits with today's usage, and their
 * subscription and billing options (what the paywall and settings show).
 */

import { requireUser } from '../../../lib/server/auth/require-user.ts';
import { featuresFor } from '../../../lib/server/billing/service.ts';
import { jsonError } from '../../../lib/server/http.ts';

export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  const user = await requireUser(request);
  if (user instanceof Response) return user;

  try {
    const body = await featuresFor(user.id);
    return body ? Response.json(body) : jsonError(404, 'user not found');
  } catch (err) {
    console.error('[api/features] GET failed', err);
    return jsonError(500, 'internal error');
  }
}
