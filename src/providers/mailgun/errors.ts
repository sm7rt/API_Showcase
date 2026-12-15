/** Mailgun error mapping (MG-5). */
import { categoryForStatus, type ErrorCategory, type NormalizedError } from "@/core/errors";
import type { RawResponse } from "@/core/provider";

/** MG-5.2: Mailgun answers 420 when a sending recipient limit is reached. */
export function categoryFor(status: number): ErrorCategory {
  return status === 420 ? "rate_limited" : categoryForStatus(status);
}

/** MG-5.1 */
export function mailgunMessage(body: unknown): string | undefined {
  const message = (body as { message?: unknown } | null)?.message;
  return typeof message === "string" && message.trim() ? message : undefined;
}

export function normalizeError(res: RawResponse): NormalizedError {
  const message = mailgunMessage(res.body) ?? `Mailgun returned HTTP ${res.status}.`;
  // MG-5.3: a connected key was valid at sign-in, so a refusal is most likely its role.
  const refused = res.status === 401 || res.status === 403;
  return {
    category: categoryFor(res.status),
    messages: refused ? ["Mailgun refused this action. Your key's role may not allow it.", message] : [message],
    raw: res.body,
  };
}
