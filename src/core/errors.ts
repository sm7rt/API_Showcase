/** Provider-neutral errors (CORE-5.8, CORE-6.5). See specs/core/design.md §5. */

export type ErrorCategory =
  | "invalid_credentials"
  | "forbidden"
  | "not_found"
  | "validation"
  | "conflict"
  | "upstream"
  | "rate_limited"
  | "timeout"
  | "network"
  | "unknown";

export interface NormalizedError {
  category: ErrorCategory;
  /** Plain-language messages for the user. */
  messages: string[];
  /** The provider's error body, redacted. */
  raw?: unknown;
}

/** Short headings for each category, for the result view. */
export const ERROR_TITLES: Record<ErrorCategory, string> = {
  invalid_credentials: "Invalid credentials",
  forbidden: "Access denied",
  not_found: "Not found",
  validation: "Invalid request",
  conflict: "Conflict",
  upstream: "Provider error",
  rate_limited: "Too many requests",
  timeout: "Timed out",
  network: "Provider unreachable",
  unknown: "Unexpected error",
};

/** CORE-5.8: give up on a provider call after 60 seconds. */
export const ACTION_TIMEOUT_MS = 60_000;

/** A generic HTTP status → category mapping. Providers may use their own. */
export function categoryForStatus(status: number): ErrorCategory {
  switch (status) {
    case 400:
    case 406:
    case 422:
      return "validation";
    case 401:
      return "invalid_credentials";
    case 403:
      return "forbidden";
    case 404:
      return "not_found";
    case 409:
      return "conflict";
    case 429:
      return "rate_limited";
    default:
      return status >= 500 ? "upstream" : "unknown";
  }
}

export function timeoutError(ms: number): NormalizedError {
  return {
    category: "timeout",
    messages: [`The provider did not respond within ${Math.round(ms / 1000)} seconds.`],
  };
}

/**
 * A failure to reach the provider. Only a known system error code is shown;
 * the original message is dropped because it can carry URLs or other details.
 */
export function networkError(cause?: unknown): NormalizedError {
  const code = systemErrorCode(cause);
  return {
    category: "network",
    messages: [
      "Could not reach the provider. Check your connection and try again." + (code ? ` (${code})` : ""),
    ],
  };
}

export function unknownError(): NormalizedError {
  return { category: "unknown", messages: ["Something went wrong. Please try again."] };
}

/** CORE-5.15: failures after which nobody knows whether the provider made the change. */
const UNCLEAR: ReadonlySet<ErrorCategory> = new Set(["timeout", "network", "upstream", "unknown"]);

export const CHECK_FIRST = "The change may have been made anyway. Check before running it again.";

export function withUnclearOutcome(error: NormalizedError): NormalizedError {
  return UNCLEAR.has(error.category) ? { ...error, messages: [...error.messages, CHECK_FIRST] } : error;
}

/** Raised by withTimeout when the time limit passes. */
export class TimeoutError extends Error {
  constructor(public readonly ms: number) {
    super(`Timed out after ${ms} ms`);
    this.name = "TimeoutError";
  }
}

/**
 * Runs fn with an AbortSignal that fires after `ms` or when `parent` aborts.
 * Rejects with TimeoutError when the time limit is what stopped it.
 */
export async function withTimeout<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  ms: number,
  parent?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new TimeoutError(ms));
  }, ms);
  const onParentAbort = () => controller.abort(parent?.reason);
  if (parent?.aborted) onParentAbort();
  else parent?.addEventListener("abort", onParentAbort, { once: true });

  try {
    return await Promise.race([
      fn(controller.signal),
      new Promise<never>((_, reject) => {
        controller.signal.addEventListener("abort", () => reject(controller.signal.reason), { once: true });
      }),
    ]);
  } catch (error) {
    if (timedOut) throw new TimeoutError(ms);
    throw error;
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener("abort", onParentAbort);
  }
}

/** Maps anything thrown while calling a provider to a NormalizedError. */
export function errorFromThrown(error: unknown): NormalizedError {
  if (error instanceof TimeoutError) return timeoutError(error.ms);
  if (error instanceof TypeError || systemErrorCode(error)) return networkError(error);
  return unknownError();
}

const SYSTEM_CODE = /^E[A-Z]+$/;

/** Node puts codes like ECONNREFUSED on the error or its cause (fetch). */
function systemErrorCode(error: unknown): string | undefined {
  for (let node = error, depth = 0; node && typeof node === "object" && depth < 3; depth++) {
    const code = (node as { code?: unknown }).code;
    if (typeof code === "string" && SYSTEM_CODE.test(code)) return code;
    node = (node as { cause?: unknown }).cause;
  }
  return undefined;
}
