/** Builders for Mailgun's actions, so each definition stays a few lines of data. */
import { z } from "zod";
import type { ActionDef, HttpMethod, ResultColumn, ResultLink } from "@/core/provider";

interface ListSpec {
  /** Where the array is, e.g. "items". */
  at: string;
  /** [key, label] pairs (MG-4.1). */
  columns: [key: string, label: string][];
  /** Set when Mailgun pages the endpoint (MG-4.2). */
  paged?: boolean;
}

interface ReadSpec {
  id: string;
  name: string;
  description: string;
  category: string;
  path: string;
  params?: z.ZodRawShape;
  query?: z.ZodRawShape;
  list?: ListSpec;
  /** MG-4.4: field → [Get action, its path parameter]. */
  links?: Record<string, [actionId: string, param: string]>;
}

/** A GET action. */
export function get(spec: ReadSpec): ActionDef {
  const params: ActionDef["params"] = {};
  if (spec.params) params.path = z.object(spec.params);
  if (spec.query) params.query = z.object(spec.query);
  const result = hints(spec);
  return {
    id: spec.id,
    name: spec.name,
    description: spec.description,
    category: spec.category,
    kind: "read",
    method: "GET",
    path: spec.path,
    params,
    ...(result ? { result } : {}),
  };
}

/** A read-only query Mailgun serves over POST (MG-3.2). */
export function query({ body, ...spec }: Omit<ReadSpec, "query" | "params"> & { body: z.ZodRawShape }): ActionDef {
  return { ...get(spec), method: "POST", params: { body: z.object(body) } };
}

function hints({ list, links }: ReadSpec): ActionDef["result"] {
  if (!list && !links) return undefined;
  return {
    ...(list
      ? {
          listPath: list.at,
          columns: list.columns.map(([key, label]): ResultColumn => ({ key, label })),
          ...(list.paged ? { pagination: "cursor" as const } : {}),
        }
      : {}),
    ...(links
      ? { links: Object.entries(links).map(([field, [actionId, param]]): ResultLink => ({ field, actionId, param })) }
      : {}),
  };
}

/** A plain shape, or a z.object() with rules across fields. */
type Fields = z.ZodRawShape | z.ZodObject;
const toObject = (fields: Fields): z.ZodObject => (fields instanceof z.ZodObject ? fields : z.object(fields));

type ChangeSpec = Pick<ActionDef, "id" | "name" | "description" | "category" | "path"> & {
  params?: z.ZodRawShape;
  query?: Fields;
  body?: Fields;
  /** How the body is sent; multipart unless the reference says otherwise (design §3). */
  as?: "json" | "multipart" | "form";
  /** CORE-3.7 */
  sensitive?: string[];
  extraBodyField?: string;
};

function change(kind: "write" | "destructive", method: HttpMethod, spec: ChangeSpec): ActionDef {
  const { params, query, body, as = "multipart", sensitive, extraBodyField, ...rest } = spec;
  return {
    ...rest,
    kind,
    method,
    params: {
      ...(params ? { path: z.object(params) } : {}),
      ...(query ? { query: toObject(query) } : {}),
      ...(body ? { body: toObject(body) } : {}),
    },
    ...(body && as !== "json" ? { bodyEncoding: as } : {}),
    ...(sensitive ? { sensitive } : {}),
    ...(extraBodyField ? { extraBodyField } : {}),
  };
}

type Method = Exclude<HttpMethod, "GET">;
/** Asks for confirmation (CORE-5.5). */
export const write = (method: Exclude<Method, "DELETE">, spec: ChangeSpec) => change("write", method, spec);
/** MG-3.4: cannot be undone, so the region must be typed to confirm (CORE-5.6). */
export const destroy = (method: Method, spec: ChangeSpec) => change("destructive", method, spec);
