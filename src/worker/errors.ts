import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ApiErrorCode, AppEnv } from '../shared/types';

/**
 * Consistent API error envelope for every /api/* failure: { error: <Persian message>, code: <stable English code> }.
 * See docs/API_CONTRACT.md §1.1.
 */
export function apiError(
  c: Context<AppEnv>,
  status: ContentfulStatusCode,
  code: ApiErrorCode,
  message: string
): Response {
  return c.json({ error: message, code }, status);
}
