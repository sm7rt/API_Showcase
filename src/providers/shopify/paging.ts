/** Cursor paging (SHOP-4.1, design §5). */
import type { Cursor, ProviderRequest, RawResponse } from "@/core/provider";

interface PageInfo {
  hasNextPage?: boolean;
  endCursor?: string | null;
}

export function nextCursor(res: RawResponse): { next?: string } {
  const data = (res.body as { data?: Record<string, { pageInfo?: PageInfo } | null> } | null)?.data ?? {};
  const page = Object.values(data)[0]?.pageInfo;
  return page?.hasNextPage && page.endCursor ? { next: page.endCursor } : {};
}

export function applyCursor(req: ProviderRequest, cursor: Cursor): ProviderRequest {
  if (!cursor.after) return req;
  const body = req.body as { query: string; variables?: Record<string, unknown> };
  return { ...req, body: { ...body, variables: { ...body.variables, after: cursor.after } } };
}
