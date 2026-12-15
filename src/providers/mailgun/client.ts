/** Mailgun HTTP client (MG-1.3, 1.5). */
import type { ProviderRequest, RawResponse } from "@/core/provider";
import { BASE_URLS, type MailgunCredentials } from "./credentials";

/** MG-1.5: the username is always "api". */
export function basicAuth(creds: Pick<MailgunCredentials, "apiKey">): string {
  return Buffer.from(`api:${creds.apiKey}`, "utf8").toString("base64");
}

export function mailgunUrl(req: ProviderRequest, creds: MailgunCredentials): URL {
  const url = new URL(BASE_URLS[creds.region]);
  url.pathname = req.path;
  for (const [key, value] of Object.entries(req.query)) {
    for (const item of [value].flat()) url.searchParams.append(key, item);
  }
  return url;
}

export async function send(req: ProviderRequest, creds: MailgunCredentials, signal: AbortSignal): Promise<RawResponse> {
  const headers: Record<string, string> = { Authorization: `Basic ${basicAuth(creds)}`, Accept: "application/json" };
  if (req.body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(mailgunUrl(req, creds), {
    method: req.method,
    signal,
    headers,
    body: req.body === undefined ? undefined : JSON.stringify(req.body),
    redirect: "error",
  });
  return {
    status: res.status,
    headers: Object.fromEntries(res.headers),
    body: await res.json().catch(() => null),
  };
}
