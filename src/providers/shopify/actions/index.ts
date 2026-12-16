/** Builds the catalog from generated.json, with the hand-made parts on top (SHOP-3). */
import type { ActionDef, ActionKind } from "@/core/provider";
import { GRAPHQL_PATH } from "../client";
import generated from "../generated.json";
import { inputsSchema, type GeneratedInput } from "./inputs";
import { OVERRIDES } from "./overrides";
import { rawMutation, rawQuery } from "./raw";

interface GeneratedOperation {
  operation: string;
  id: string;
  name: string;
  description: string;
  category: string;
  kind: string;
  document: string;
  inputs?: GeneratedInput[];
  list?: { at: string; paged?: boolean; columns?: string[][] };
  /** The action that fetches one of these records by `id`. */
  link?: string;
}

/** The categories people use most come first; the rest follow by name. */
const FIRST = ["Shop", "Products", "Orders", "Customers", "Inventory", "Collections", "Draft orders", "Fulfillment", "Discounts"];
const rank = (category: string) => (FIRST.includes(category) ? FIRST.indexOf(category) : FIRST.length);

function toAction(op: GeneratedOperation): ActionDef {
  const own = OVERRIDES[op.id] ?? {};
  const columns = own.columns ?? op.list?.columns;
  return {
    id: op.id,
    name: own.name ?? op.name,
    description: own.description ?? op.description,
    category: op.category,
    kind: op.kind as ActionKind,
    method: "POST",
    path: GRAPHQL_PATH,
    graphql: op.document,
    ...(own.sensitive ? { sensitive: own.sensitive } : {}),
    params: op.inputs ? { body: inputsSchema(op.inputs) } : {},
    ...(op.list
      ? {
          result: {
            listPath: op.list.at,
            ...(columns ? { columns: columns.map(([key, label]) => ({ key, label })) } : {}),
            ...(op.list.paged ? { pagination: "cursor" as const } : {}),
            ...(op.link ? { links: [{ field: "id", actionId: op.link, param: "id" }] } : {}),
          },
        }
      : op.link
        ? { result: { links: [{ field: "id", actionId: op.link, param: "id" }] } }
        : {}),
  };
}

const operations = (generated.operations as GeneratedOperation[])
  .map(toAction)
  .sort((a, b) => rank(a.category) - rank(b.category) || a.category.localeCompare(b.category));

const secrets = [...new Set(operations.flatMap((a) => a.sensitive ?? []))];

export const shopifyActions: ActionDef[] = [rawQuery, rawMutation(secrets), ...operations];
