/** Cursor paging (FINIX-3.3, FINIX-4.2). */
import type { Cursor, ProviderRequest, RawResponse } from "@/core/provider";

interface FinixPage {
  limit?: unknown;
  next_cursor?: unknown;
}

/**
 * The next page's cursor. Finix still sends next_cursor on the last page, so a
 * page holding fewer items than its limit also means there is no next page.
 */
export function nextCursor(res: RawResponse): { next?: string } {
  const body = res.body as { page?: FinixPage; _embedded?: Record<string, unknown> } | null;
  const cursor = body?.page?.next_cursor;
  if (typeof cursor !== "string" || !cursor) return {};

  const limit = body?.page?.limit;
  const list = body?._embedded ? Object.values(body._embedded).find(Array.isArray) : [];
  const count = Array.isArray(list) ? list.length : 0;
  if (typeof limit === "number" && count < limit) return {};
  return { next: cursor };
}

export function applyCursor(req: ProviderRequest, cursor: Cursor): ProviderRequest {
  const query = { ...req.query };
  delete query.after_cursor;
  delete query.before_cursor;
  if (cursor.after) query.after_cursor = cursor.after;
  else if (cursor.before) query.before_cursor = cursor.before;
  return { ...req, query };
}
