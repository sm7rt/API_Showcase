import type { ActionDef, ActionInput, ProviderRequest } from "./provider";

/** Matches `{param}` placeholders in a path template. */
const PLACEHOLDER = /\{([A-Za-z0-9_]+)\}/g;

export class BuildRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BuildRequestError";
  }
}

/** Names of the `{placeholders}` in a path template, in order. */
export function pathPlaceholders(template: string): string[] {
  return [...template.matchAll(PLACEHOLDER)].map((m) => m[1]);
}

/** What buildRequest needs from an action: an ActionDef on the server, or its summary in the browser. */
export type RequestTemplate = Pick<ActionDef, "method" | "path" | "fixedBody" | "extraBodyField" | "bodyEncoding" | "graphql"> & {
  params: { body?: unknown };
};

/**
 * Builds the provider request for an action from already-validated input (CORE-5.4).
 * The same function feeds the request preview and the real call, so they cannot differ.
 */
export function buildRequest(action: RequestTemplate, input: ActionInput = {}): ProviderRequest {
  const request: ProviderRequest = {
    method: action.method,
    path: fillPath(action.path, input.path ?? {}),
    query: serializeQuery(input.query ?? {}),
  };
  if (action.graphql) {
    // CORE-5.14: the form's values are the document's variables.
    request.body = { query: action.graphql, variables: input.body ?? {} };
    return request;
  }
  const own = action.params.body ? spreadExtra(input.body, action.extraBodyField) : undefined;
  if (action.fixedBody) {
    request.body = { ...(isPlainObject(own) ? own : {}), ...action.fixedBody };
  } else if (own !== undefined) {
    request.body = own;
  }
  if (action.bodyEncoding && action.bodyEncoding !== "json" && request.body !== undefined) {
    request.encoding = action.bodyEncoding;
  }
  return request;
}

/** Merges body[extraKey] into the body's top level; fields named in the body win. */
function spreadExtra(body: unknown, extraKey: string | undefined): unknown {
  if (!extraKey || !isPlainObject(body)) return body;
  const { [extraKey]: extra, ...named } = body;
  return isPlainObject(extra) ? { ...extra, ...named } : named;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fillPath(template: string, values: Record<string, unknown>): string {
  return template.replace(PLACEHOLDER, (_, name: string) => {
    const value = values[name];
    if (value === undefined || value === null || value === "") {
      throw new BuildRequestError(`Missing path parameter "${name}"`);
    }
    if (typeof value === "object") {
      throw new BuildRequestError(`Path parameter "${name}" must be a single value`);
    }
    // URL parsers resolve these even when encoded, so /items/{id} would become /items/ or its parent.
    if (value === "." || value === "..") {
      throw new BuildRequestError(`Path parameter "${name}" cannot be "${value}"`);
    }
    return encodeURIComponent(String(value));
  });
}

/** Skips empty values, repeats array keys, and writes dates as ISO 8601. */
function serializeQuery(values: Record<string, unknown>): Record<string, string | string[]> {
  const query: Record<string, string | string[]> = {};
  for (const [key, value] of Object.entries(values)) {
    if (Array.isArray(value)) {
      const items = value.filter(isPresent).map((item) => scalar(key, item));
      if (items.length > 0) query[key] = items;
    } else if (isPresent(value)) {
      query[key] = scalar(key, value);
    }
  }
  return query;
}

function isPresent(value: unknown): boolean {
  return value !== undefined && value !== null && value !== "";
}

function scalar(key: string, value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    throw new BuildRequestError(`Query parameter "${key}" must be a single value or a list`);
  }
  return String(value);
}
