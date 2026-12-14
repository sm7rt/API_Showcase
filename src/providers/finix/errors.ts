/** Finix error mapping (FINIX-5). */
import type { ErrorCategory, NormalizedError } from "@/core/errors";
import type { RawResponse, SessionInfo } from "@/core/provider";

const STATUS_CATEGORY: Record<number, ErrorCategory> = {
  400: "validation",
  401: "invalid_credentials",
  402: "upstream",
  403: "forbidden",
  404: "not_found",
  406: "validation",
  409: "conflict",
  422: "validation",
  429: "rate_limited",
};

export function categoryFor(status: number): ErrorCategory {
  return STATUS_CATEGORY[status] ?? (status >= 500 ? "upstream" : "unknown");
}

interface FinixErrorItem {
  code?: unknown;
  logref?: unknown;
  message?: unknown;
}

/** FINIX-5.1: "<message> (<code>, logref <logref>)" for each item in _embedded.errors. */
export function finixMessages(body: unknown): string[] {
  const errors = (body as { _embedded?: { errors?: unknown } } | null)?._embedded?.errors;
  if (!Array.isArray(errors)) return [];
  return errors
    .map((item: FinixErrorItem) => {
      if (typeof item?.message !== "string") return undefined;
      const details = [typeof item.code === "string" ? item.code : undefined, typeof item.logref === "string" ? `logref ${item.logref}` : undefined]
        .filter(Boolean)
        .join(", ");
      return details ? `${item.message} (${details})` : item.message;
    })
    .filter((m): m is string => !!m);
}

export function normalizeError(res: RawResponse, session: SessionInfo): NormalizedError {
  const category = categoryFor(res.status);
  const messages = finixMessages(res.body);
  const lead: string[] = [];
  if (res.status === 403) {
    // FINIX-5.3
    const role = session.attributes.role;
    lead.push(
      role
        ? `Access denied: your API key (role ${role}) is not allowed to perform this action.`
        : "Access denied: your API key is not allowed to perform this action.",
    );
  } else if (res.status === 402) {
    lead.push("The card processor declined or failed the request.");
  }
  const all = [...lead, ...messages];
  return { category, messages: all.length > 0 ? all : [`Finix returned HTTP ${res.status}.`], raw: res.body };
}
