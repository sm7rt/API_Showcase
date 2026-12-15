/** Builders for the Finix read actions, so each definition stays a few lines of data. */
import { z } from "zod";
import type { ActionDef, ResultColumn } from "@/core/provider";
import { finixId, limitOnly, tags } from "../schemas";

export const col = (key: string, label: string): ResultColumn => ({ key, label });
export const ID = col("id", "ID");
export const CREATED = col("created_at", "Created");

interface ListSpec {
  id: string;
  name: string;
  description: string;
  category: string;
  path: string;
  /** Key under _embedded, e.g. "transfers" (FINIX-4.1). */
  listKey: string;
  columns: ResultColumn[];
  query?: z.ZodObject;
  pathParams?: z.ZodObject;
  /** Defaults to cursor paging; false for offset-paged endpoints. */
  cursor?: boolean;
}

export function listAction(spec: ListSpec): ActionDef {
  const params: ActionDef["params"] = { query: spec.query ?? limitOnly };
  if (spec.pathParams) params.path = spec.pathParams;
  return {
    id: spec.id,
    name: spec.name,
    description: spec.description,
    category: spec.category,
    kind: "read",
    method: "GET",
    path: spec.path,
    params,
    result: {
      listPath: `_embedded.${spec.listKey}`,
      columns: spec.columns,
      ...(spec.cursor === false ? {} : { pagination: "cursor" as const }),
    },
  };
}

interface GetSpec {
  id: string;
  name: string;
  description: string;
  category: string;
  /** e.g. "/transfers/{transfer_id}" */
  path: string;
  param: string;
  label: string;
  example: string;
}

export function getAction(spec: GetSpec): ActionDef {
  return {
    id: spec.id,
    name: spec.name,
    description: spec.description,
    category: spec.category,
    kind: "read",
    method: "GET",
    path: spec.path,
    params: { path: idParam(spec.param, spec.label, spec.example) },
  };
}

/** A path-params object with one ID, keyed to match the path placeholder. */
export function idParam(param: string, label: string, example: string): z.ZodObject {
  return z.object({ [param]: finixId(label, example) });
}

/** A free-form object, edited as JSON (FINIX-7.3). */
export const jsonObject = (description: string) =>
  z.record(z.string(), z.unknown()).describe(description).meta({ "x-widget": "json" });

/** A list, edited as JSON (FINIX-7.3). */
export const jsonArray = (description: string, item: z.ZodType = z.unknown()) =>
  z.array(item).min(1).describe(description).meta({ "x-widget": "json" });

/** A list of resource IDs, edited as JSON, e.g. ["ID1", "ID2"]. */
export const idList = (label: string, example: string) =>
  jsonArray(`${label} IDs as a JSON list, e.g. ["${example}"]`, z.string().trim().min(1));

interface TagsSpec {
  id: string;
  name: string;
  category: string;
  path: string;
  /** Path parameters, e.g. idParam("fee_id", "Fee", "FE…"). */
  pathParams: z.ZodObject;
  noun: string;
}

/** PUT <path> with { tags }: the "update tags" pattern many Finix resources share. */
export function tagsAction(spec: TagsSpec): ActionDef {
  return {
    id: spec.id,
    name: spec.name,
    description: `Replace the key–value tags on a ${spec.noun}.`,
    category: spec.category,
    kind: "write",
    method: "PUT",
    path: spec.path,
    params: { path: spec.pathParams, body: z.object({ tags }) },
  };
}
