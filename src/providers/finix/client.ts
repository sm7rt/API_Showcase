/** Finix HTTP client (FINIX-1.3, 1.4, FINIX-4.3, 4.5). */
import type { ProviderRequest, RawResponse } from "@/core/provider";
import { BASE_URLS, type FinixCredentials } from "./credentials";

export const FINIX_VERSION = "2022-02-01";

export function basicAuth(creds: Pick<FinixCredentials, "username" | "password">): string {
  return Buffer.from(`${creds.username}:${creds.password}`, "utf8").toString("base64");
}

export function finixUrl(req: ProviderRequest, creds: FinixCredentials): URL {
  const url = new URL(req.path, BASE_URLS[creds.environment]);
  for (const [key, value] of Object.entries(req.query)) {
    for (const item of [value].flat()) url.searchParams.append(key, item);
  }
  return url;
}

export async function send(req: ProviderRequest, creds: FinixCredentials, signal: AbortSignal): Promise<RawResponse> {
  const res = await fetch(finixUrl(req, creds), {
    method: req.method,
    signal,
    headers: {
      Authorization: `Basic ${basicAuth(creds)}`,
      "Finix-Version": FINIX_VERSION,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: req.body === undefined ? undefined : JSON.stringify(req.body),
    redirect: "error",
  });
  return {
    status: res.status,
    headers: Object.fromEntries(res.headers),
    body: await parseBody(res),
    requestId: firstValue(res.headers.get("x-request-id")),
  };
}

/** Finix sends x-request-id twice, which Headers.get joins as "id, id". */
function firstValue(header: string | null): string | undefined {
  return header?.split(",")[0].trim() || undefined;
}

/** FINIX-4.5: Finix answers with application/vnd.finix.1.0.0+json, so parse by content, not type. */
async function parseBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
