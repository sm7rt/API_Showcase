/**
 * Files sent to and received from providers (CORE-5.9, 6.8). A file travels
 * inside the app's JSON as { name, type, size, data } with data in base64.
 * See specs/core/design.md §6, "Files, extra fields and sensitive fields".
 */
import { z } from "zod";

/** CORE-5.9, 6.8: the largest file the app moves, in bytes. */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_BASE64_LENGTH = Math.ceil(MAX_FILE_BYTES / 3) * 4;

export interface FileValue {
  name: string;
  /** MIME type; may be empty when the browser doesn't know it. */
  type: string;
  size: number;
  /** Base64, no data: URL prefix. */
  data: string;
}

/** A file field. The form shows a file picker (x-widget: file). */
export function fileSchema(description = "File to upload, at most 10 MB") {
  return z
    .object({
      name: z.string().min(1),
      type: z.string(),
      size: z.number().int().min(1, { error: "The file is empty" }).max(MAX_FILE_BYTES, { error: "Files can be at most 10 MB" }),
      data: z.base64().max(MAX_BASE64_LENGTH, { error: "Files can be at most 10 MB" }),
    })
    .describe(description)
    .meta({ "x-widget": "file" });
}

export function isFileValue(value: unknown): value is FileValue {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.name === "string" && typeof v.type === "string" && typeof v.size === "number" && typeof v.data === "string";
}

/** The body as shown in previews and results: files keep name, type and size, not their bytes. */
export function withoutFileData(body: unknown): unknown {
  if (isFileValue(body)) return { name: body.name, type: body.type, size: body.size };
  if (Array.isArray(body)) return body.map(withoutFileData);
  if (typeof body === "object" && body !== null) {
    return Object.fromEntries(Object.entries(body).map(([k, v]) => [k, withoutFileData(v)]));
  }
  return body;
}

/** "1.2 MB", "340 KB", "12 B". */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}
