/** Finix HTTP client (FINIX-1.3, 1.4, FINIX-4.3, 4.5, FINIX-7.6). */
import { isFileValue, type FileValue } from "@/core/files";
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
  const multipart = req.encoding === "multipart";
  const headers: Record<string, string> = {
    Authorization: `Basic ${basicAuth(creds)}`,
    "Finix-Version": FINIX_VERSION,
    // Not application/json: the settlement queue answers that with 406, and
    // downloads are binary. Finix sends JSON (hal+json) either way.
    Accept: "*/*",
  };
  // For multipart, fetch sets Content-Type itself, with the boundary.
  if (!multipart) headers["Content-Type"] = "application/json";
  const res = await fetch(finixUrl(req, creds), {
    method: req.method,
    signal,
    headers,
    body: req.body === undefined ? undefined : multipart ? toFormData(req.body) : JSON.stringify(req.body),
    redirect: "error",
  });
  const { body, file } = await readBody(res);
  return {
    status: res.status,
    headers: Object.fromEntries(res.headers),
    body,
    ...(file ? { file } : {}),
    requestId: firstValue(res.headers.get("x-request-id")),
  };
}

/** FINIX-7.6: files become file parts; other values are sent as text. */
export function toFormData(body: unknown): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries((body ?? {}) as Record<string, unknown>)) {
    if (value === undefined || value === null) continue;
    if (isFileValue(value)) {
      const bytes = Buffer.from(value.data, "base64");
      form.append(key, new Blob([bytes], { type: value.type || "application/octet-stream" }), value.name);
    } else {
      form.append(key, typeof value === "object" ? JSON.stringify(value) : String(value));
    }
  }
  return form;
}

/** Finix sends x-request-id twice, which Headers.get joins as "id, id". */
function firstValue(header: string | null): string | undefined {
  return header?.split(",")[0].trim() || undefined;
}

/**
 * FINIX-4.5: Finix answers with application/vnd.finix.1.0.0+json, so JSON is
 * recognised by content. FINIX-7.6: a non-JSON, non-text response is a file.
 */
async function readBody(res: Response): Promise<{ body: unknown; file?: FileValue }> {
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length === 0) return { body: null };
  const type = res.headers.get("content-type")?.split(";")[0].trim() ?? "";
  const looksLikeText = !type || type.includes("json") || type.startsWith("text/");
  if (looksLikeText) {
    try {
      return { body: JSON.parse(bytes.toString("utf8")) };
    } catch {
      if (type.includes("json") || !type) return { body: null };
    }
  }
  const name = fileName(res.headers.get("content-disposition"));
  const sniffed = type === "application/octet-stream" || !type ? sniff(bytes) : undefined;
  return {
    body: null,
    file: {
      name: sniffed && !/\.[a-z0-9]+$/i.test(name) ? `${name}.${sniffed.ext}` : name,
      type: sniffed?.type ?? type,
      size: bytes.length,
      data: bytes.toString("base64"),
    },
  };
}

/** Finix serves files as application/octet-stream with no filename; uploads are only JPG, PNG, PDF or TIFF. */
const SIGNATURES: { magic: number[]; type: string; ext: string }[] = [
  { magic: [0x25, 0x50, 0x44, 0x46], type: "application/pdf", ext: "pdf" },
  { magic: [0x89, 0x50, 0x4e, 0x47], type: "image/png", ext: "png" },
  { magic: [0xff, 0xd8, 0xff], type: "image/jpeg", ext: "jpg" },
  { magic: [0x49, 0x49, 0x2a, 0x00], type: "image/tiff", ext: "tiff" },
  { magic: [0x4d, 0x4d, 0x00, 0x2a], type: "image/tiff", ext: "tiff" },
];

function sniff(bytes: Buffer): { type: string; ext: string } | undefined {
  return SIGNATURES.find((s) => s.magic.every((b, i) => bytes[i] === b));
}

/** The filename from Content-Disposition, or "download". */
export function fileName(disposition: string | null): string {
  const star = disposition?.match(/filename\*=(?:UTF-8'')?([^;]+)/i)?.[1];
  if (star) return decodeURIComponent(star.trim().replace(/^"|"$/g, ""));
  const plain = disposition?.match(/filename="?([^";]+)"?/i)?.[1];
  return plain?.trim() || "download";
}
