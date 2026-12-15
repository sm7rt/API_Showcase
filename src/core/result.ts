/** The outcome of running an action, as sent to the browser (CORE-6). See design §5. */
import type { FileValue } from "./files";
import type { NormalizedError } from "./errors";
import type { ProviderRequest } from "./provider";

export interface ActionResult {
  ok: boolean;
  /** HTTP status from the provider; 0 for a network error or timeout. */
  status: number;
  durationMs: number;
  requestId?: string;
  /** What was sent, without credentials, for the request tab and history. */
  request: ProviderRequest;
  /** Parsed response body, redacted. */
  data?: unknown;
  /** The list items, when the action declares result.listPath. */
  items?: unknown[];
  cursor?: { next?: string; prev?: string };
  /** CORE-6.8: a downloaded file. History keeps it without `data`. */
  file?: FileValue;
  error?: NormalizedError;
}

/** Reads a dot path such as "_embedded.transfers" from a JSON value. */
export function getAtPath(value: unknown, path: string): unknown {
  let node = value;
  for (const key of path.split(".")) {
    if (node === null || typeof node !== "object") return undefined;
    node = (node as Record<string, unknown>)[key];
  }
  return node;
}
