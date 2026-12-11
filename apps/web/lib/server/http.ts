/** Request/response helpers shared by the API route handlers. */

import 'server-only';

import type { EntitlementErrorCode } from '@panorist/core/features';
import { isPlainObject } from '@panorist/core/validation';

/**
 * Uniform JSON error response. Messages must be static strings — never raw
 * error objects — so provider URLs, keys or secrets can't leak. `code` is a
 * machine-readable reason the apps act on (e.g. show the paywall).
 */
export function jsonError(status: number, error: string, code?: EntitlementErrorCode): Response {
  return Response.json(code ? { error, code } : { error }, { status });
}

/** Parse a JSON object body; null for invalid JSON or a non-object. */
export async function readJsonObject(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return isPlainObject(body) ? body : null;
  } catch {
    return null;
  }
}
