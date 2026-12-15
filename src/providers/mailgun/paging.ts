/**
 * Mailgun's three paging styles (MG-4.2, 4.3). See specs/providers/mailgun/design.md §4.
 * The cursor says which style it is: "link:<path?query>", "skip:<offset>" or "token:<token>".
 */
import type { Cursor, ProviderRequest, RawResponse } from "@/core/provider";

type Json = Record<string, unknown>;
const asObject = (value: unknown): Json => (typeof value === "object" && value !== null ? (value as Json) : {});

/** Events carry their page token as one more path segment. */
const EVENTS_PATH = /^(\/v3\/[^/]+\/events)(?:\/[^/]+)?$/;

export function nextCursor(res: RawResponse, req: ProviderRequest): { next?: string } {
  const body = asObject(res.body);
  const count = countItems(body);
  if (count === 0) return {}; // paging links are present even past the last page

  if (req.method === "POST") {
    const page = asObject(body.pagination);
    if (typeof page.next === "string") return page.next ? { next: `token:${page.next}` } : {};
    const sent = asObject(asObject(req.body).pagination);
    return nextOffset(count, number(page.skip) ?? number(sent.skip), number(page.limit) ?? number(sent.limit), number(page.total));
  }

  if (body.paging !== undefined) {
    const paging = asObject(body.paging);
    const link = paging.next ?? paging.Next; // dynamic pools capitalise it
    const target = typeof link === "string" ? parseLink(link, req.path) : undefined;
    return target ? { next: `link:${target.pathname}${target.search}` } : {};
  }
  return nextOffset(count, number(req.query.skip), number(req.query.limit), number(body.total_count) ?? number(body.total));
}

/** The cursor comes back through the browser, so it is checked again here. A bad one gives the first page. */
export function applyCursor(req: ProviderRequest, cursor: Cursor): ProviderRequest {
  const [, style, value] = cursor.after?.match(/^(link|skip|token):(.+)$/) ?? [];
  if (style === "link" && req.method === "GET") {
    const target = parseLink(value, req.path);
    if (!target) return req;
    const query = toQuery(target.searchParams);
    // An events token already holds the filters. Other links may leave some out, so keep the user's.
    return EVENTS_PATH.test(req.path)
      ? { ...req, path: target.pathname, query }
      : { ...req, query: { ...req.query, ...query } };
  }
  if (style === "skip" && /^\d+$/.test(value)) {
    return req.method === "POST" ? withPagination(req, { skip: Number(value) }) : { ...req, query: { ...req.query, skip: value } };
  }
  if (style === "token" && req.method === "POST") return withPagination(req, { token: value });
  return req;
}

/** MG-4.3: the link's path and query, when it points to the same endpoint. The host is never used. */
function parseLink(link: string, requestPath: string): URL | undefined {
  let url: URL;
  try {
    url = new URL(link, "https://mailgun.invalid");
  } catch {
    return undefined;
  }
  const same = endpoint(url.pathname);
  return same !== undefined && same === endpoint(requestPath) ? url : undefined;
}

/** A path without its events token, decoded so that "a%40b.com" equals "a@b.com". */
function endpoint(path: string): string | undefined {
  try {
    const base = path.match(EVENTS_PATH)?.[1] ?? path;
    return JSON.stringify(base.split("/").map(decodeURIComponent));
  } catch {
    return undefined;
  }
}

function nextOffset(count: number, skip = 0, limit?: number, total?: number): { next?: string } {
  if (!limit || count < limit) return {};
  const next = skip + limit;
  // Tags report a total of 0 unless asked for it.
  return total && next >= total ? {} : { next: `skip:${next}` };
}

function withPagination(req: ProviderRequest, change: Json): ProviderRequest {
  const body = asObject(req.body);
  return { ...req, body: { ...body, pagination: { ...asObject(body.pagination), ...change } } };
}

/** Lists sit under "items" or a resource name, or under template.versions. */
function countItems(body: Json): number {
  const lists = [...Object.values(body), asObject(body.template).versions];
  const list = Array.isArray(body.items) ? body.items : lists.find(Array.isArray);
  return Array.isArray(list) ? list.length : 0;
}

function number(value: unknown): number | undefined {
  const n = typeof value === "string" && value ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
}

function toQuery(params: URLSearchParams): ProviderRequest["query"] {
  const query: ProviderRequest["query"] = {};
  for (const key of new Set(params.keys())) {
    const all = params.getAll(key);
    query[key] = all.length > 1 ? all : all[0];
  }
  return query;
}
