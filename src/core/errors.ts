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
