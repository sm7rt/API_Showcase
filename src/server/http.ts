/** Small helpers shared by the API handlers. See specs/core/design.md §5. */

export type ApiErrorCode =
  | "bad_origin"
  | "bad_request"
  | "not_found"
  | "provider_unavailable"
  | "invalid_input"
  | "verification_failed"
  | "not_connected"
  | "session_expired"
  | "wrong_provider"
  | "action_unavailable";

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
    /** Field errors keyed by path, e.g. "body.amount" or "credentials.username". */
    fields?: Record<string, string[]>;
    /** Extra detail, e.g. a provider's NormalizedError. Always redacted. */
    detail?: unknown;
  };
}

export function json(data: unknown, init: { status?: number; cookie?: string } = {}): Response {
  const headers = new Headers({ "content-type": "application/json", "cache-control": "no-store" });
  if (init.cookie) headers.append("set-cookie", init.cookie);
  return new Response(JSON.stringify(data), { status: init.status ?? 200, headers });
}

export function apiError(
  status: number,
  code: ApiErrorCode,
  message: string,
  extra: { fields?: Record<string, string[]>; detail?: unknown; cookie?: string } = {},
): Response {
  const body: ApiErrorBody = { error: { code, message } };
  if (extra.fields) body.error.fields = extra.fields;
  if (extra.detail !== undefined) body.error.detail = extra.detail;
  return json(body, { status, cookie: extra.cookie });
}

export const badOrigin = () => apiError(403, "bad_origin", "Request must come from this app.");

/** Parses a JSON request body; undefined when it is missing or not valid JSON. */
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}
