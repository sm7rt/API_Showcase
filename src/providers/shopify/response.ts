import type { RawResponse } from "@/core/provider";

/** The token endpoint can answer with an HTML page that names the error, e.g. "Oauth error app_not_installed: …". */
const OAUTH_PAGE = /Oauth error ([a-z_]+): ([^<\n]+)/i;

export async function toRawResponse(res: Response): Promise<RawResponse> {
  const text = await res.text();
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    const [, error, description] = OAUTH_PAGE.exec(text) ?? [];
    if (error) body = { error, error_description: description.trim() };
  }
  const requestId = res.headers.get("x-request-id");
  return { status: res.status, headers: Object.fromEntries(res.headers), body, ...(requestId ? { requestId } : {}) };
}
