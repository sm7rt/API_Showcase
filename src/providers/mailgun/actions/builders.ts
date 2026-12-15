/** Builders for Mailgun's read actions, so each definition stays a few lines of data. */
import { z } from "zod";
import type { ActionDef, ResultColumn, ResultLink } from "@/core/provider";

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
