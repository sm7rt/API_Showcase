/** Shopify error mapping (SHOP-5). Most failures arrive with HTTP 200. */
import { categoryForStatus, type ErrorCategory, type NormalizedError } from "@/core/errors";
import type { RawResponse } from "@/core/provider";

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : undefined);

const CODES: Record<string, ErrorCategory> = {
  ACCESS_DENIED: "forbidden",
  SHOP_INACTIVE: "forbidden",
  THROTTLED: "rate_limited",
  MAX_COST_EXCEEDED: "validation",
  INTERNAL_SERVER_ERROR: "upstream",
};

/** SHOP-2.2: why a token exchange fails, in plain words. */
const OAUTH: Record<string, string> = {
  application_cannot_be_found: "Shopify knows no app with this client ID. Copy it again from your app's Settings in the Dev Dashboard.",
  app_not_installed: "The app isn't installed on this store. Install it from the Dev Dashboard, and check the store name.",
  shop_not_permitted: "The app and the store must belong to the same Shopify organization.",
  invalid_client: "Shopify did not accept this client ID and secret.",
};

const STATUS: Record<number, [ErrorCategory, string]> = {
  401: ["invalid_credentials", "Shopify did not accept these credentials."],
  402: ["forbidden", "This store is frozen. Its owner has to pay the outstanding balance first."],
  403: ["forbidden", "Shopify blocked access to this store."],
  404: ["not_found", "Shopify found no store with this name."],
  423: ["forbidden", "This store is locked. Contact Shopify support."],
  430: ["forbidden", "Shopify refused the request as a security risk."],
};

const ACCESS_HINT =
  "The app may lack an access scope this action needs. Add it to the app in the Dev Dashboard, then approve it on the store.";

/** Top-level GraphQL errors. */
function graphqlErrors(body: unknown): Json[] {
  return isObject(body) && Array.isArray(body.errors) ? body.errors.filter(isObject) : [];
}

/** A mutation's own errors: userErrors, orderCancelUserErrors, mediaUserErrors, … */
function userErrors(body: unknown): Json[] {
  if (!isObject(body) || !isObject(body.data)) return [];
  return Object.values(body.data)
    .filter(isObject)
    .flatMap((payload) => Object.entries(payload))
    .flatMap(([key, value]) => (/userErrors$/i.test(key) && Array.isArray(value) ? value.filter(isObject) : []));
}

/** SHOP-5.7: a mutation answered without user errors, so it ran, whatever `errors` says about its fields. */
function ranAnyway(body: unknown): boolean {
  if (!isObject(body) || !isObject(body.data) || userErrors(body).length > 0) return false;
  return Object.values(body.data).some((answer) => isObject(answer) && Object.keys(answer).some((key) => /userErrors$/i.test(key)));
}

const RAN = "Shopify made this change, but could not return all of the result. Don't run it again before checking.";

/** SHOP-5.1 */
export function isFailure(res: RawResponse): boolean {
  return (isObject(res.body) && !!res.body.errors) || userErrors(res.body).length > 0;
}

export function normalizeError(res: RawResponse): NormalizedError {
  const { body } = res;
  const raw = { raw: body };

  const oauth = isObject(body) ? text(body.error) : undefined;
  if (oauth) {
    const known = OAUTH[oauth];
    const detail = text((body as Json).error_description);
    return { category: "invalid_credentials", messages: [known ?? "Shopify did not accept these credentials.", ...(!known && detail ? [detail] : [])], ...raw };
  }

  const errors = graphqlErrors(body);
  if (errors.length > 0) {
    const categories = errors.map((e) => CODES[String(isObject(e.extensions) ? e.extensions.code : "")] ?? "validation");
    const category = categories.find((c) => c !== "validation") ?? "validation";
    const messages = [...new Set(errors.map((e) => text(e.message) ?? "Shopify reported an error without a message."))];
    const denied = errors.some((e) => isObject(e.extensions) && e.extensions.code === "ACCESS_DENIED");
    return { category, messages: [...(ranAnyway(body) ? [RAN] : []), ...(denied ? [ACCESS_HINT] : []), ...messages], ...raw };
  }

  const refused = userErrors(body);
  if (refused.length > 0) {
    // SHOP-5.2: name the input, e.g. "input.title: Title can't be blank".
    const messages = refused.map((e) => {
      const field = Array.isArray(e.field) ? e.field.join(".") : text(e.field);
      return `${field ? `${field}: ` : ""}${text(e.message) ?? "Invalid value"}`;
    });
    return { category: "validation", messages, ...raw };
  }

  const [category, message] = STATUS[res.status] ?? [categoryForStatus(res.status), `Shopify returned HTTP ${res.status}.`];
  // A 404 only says "Not Found", which the message already covers.
  const detail = isObject(body) && res.status !== 404 ? text(body.errors) : undefined;
  return { category, messages: [message, ...(detail ? [detail] : [])], ...raw };
}
