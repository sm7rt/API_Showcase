/** Mailgun HTTP client (MG-1.3, 1.5, 1.6, 3.3). */
import { isFileValue } from "@/core/files";
import type { ProviderRequest, RawResponse } from "@/core/provider";
import { BASE_URLS, type MailgunCredentials } from "./credentials";

/** MG-1.5: the username is always "api". */
export function basicAuth(creds: Pick<MailgunCredentials, "apiKey">): string {
  return Buffer.from(`api:${creds.apiKey}`, "utf8").toString("base64");
}

/** MG-1.6: one endpoint only works on the host that stores the mail. No other host is ever used. */
export const STORAGE_HOSTS = [
  "storage-us-east4.api.mailgun.net",
  "storage-us-west1.api.mailgun.net",
  "storage-europe-west1.api.mailgun.net",
] as const;
export const STORAGE_HOST_PARAM = "storage_host";

export function mailgunUrl(req: ProviderRequest, creds: MailgunCredentials): URL {
  const { [STORAGE_HOST_PARAM]: storageHost, ...query } = req.query;
  const host = STORAGE_HOSTS.find((h) => h === storageHost);
  const url = new URL(host ? `https://${host}` : BASE_URLS[creds.region]);
  url.pathname = req.path;
  for (const [key, value] of Object.entries(query)) {
    for (const item of [value].flat()) url.searchParams.append(key, item);
  }
  return url;
}

export async function send(req: ProviderRequest, creds: MailgunCredentials, signal: AbortSignal): Promise<RawResponse> {
  const headers: Record<string, string> = { Authorization: `Basic ${basicAuth(creds)}`, Accept: "application/json" };
  // For multipart and form bodies, fetch sets Content-Type itself.
  if (req.body !== undefined && !req.encoding) headers["Content-Type"] = "application/json";
  const res = await fetch(mailgunUrl(req, creds), {
    method: req.method,
    signal,
    headers,
    body: encodeBody(req),
    redirect: "error",
  });
  return {
    status: res.status,
    headers: Object.fromEntries(res.headers),
    body: await res.json().catch(() => null),
  };
}

function encodeBody(req: ProviderRequest): BodyInit | undefined {
  if (req.body === undefined) return undefined;
  if (!req.encoding) return JSON.stringify(req.body);
  const form = req.encoding === "multipart" ? new FormData() : new URLSearchParams();
  for (const [key, value] of formEntries(req.body)) {
    if (typeof value === "string") form.append(key, value);
    else if (form instanceof FormData) form.append(key, value.blob, value.name);
  }
  return form;
}

type FormEntry = [key: string, value: string | { blob: Blob; name: string }];

/** MG-3.3: a list becomes a repeated field, an object its JSON text, a file a file part. */
export function formEntries(body: unknown): FormEntry[] {
  return Object.entries((body ?? {}) as Record<string, unknown>).flatMap(([key, value]): FormEntry[] =>
    [value].flat().flatMap((item): FormEntry[] => {
      if (item === undefined || item === null) return [];
      if (isFileValue(item)) {
        const blob = new Blob([Buffer.from(item.data, "base64")], { type: item.type || "application/octet-stream" });
        return [[key, { blob, name: item.name }]];
      }
      return [[key, typeof item === "object" ? JSON.stringify(item) : String(item)]];
    }),
  );
}
