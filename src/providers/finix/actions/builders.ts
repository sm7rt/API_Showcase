/** Builders for the Finix read actions, so each definition stays a few lines of data. */
import { z } from "zod";
import type { ActionDef, ResultColumn } from "@/core/provider";
import { finixId, limitOnly } from "../schemas";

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
