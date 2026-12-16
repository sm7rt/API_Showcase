/** Run a GraphQL query (SHOP-3.7): for fields the ready-made actions leave out. */
import { Kind, parse } from "graphql";
import { z } from "zod";
import type { ActionDef } from "@/core/provider";
import { GRAPHQL_PATH } from "../client";

/** Why a text can't run as a read, or undefined when it can. Runs on the server, before Shopify is called. */
export function queryProblem(text: string): string | undefined {
  let operations;
  try {
    operations = parse(text).definitions.filter((d) => d.kind === Kind.OPERATION_DEFINITION);
  } catch (error) {
    return `This isn't valid GraphQL. ${(error as Error).message}`;
  }
  if (operations.some((o) => o.operation !== "query")) return "Only queries can run here, not mutations or subscriptions";
  if (operations.length !== 1) return "Enter exactly one query";
  return undefined;
}

export const rawQuery: ActionDef = {
  id: "graphql.query",
  name: "Run a GraphQL query",
  description: "Write your own query to choose the fields you get back. It can only read.",
  category: "GraphQL",
  kind: "read",
  method: "POST",
  path: GRAPHQL_PATH,
  params: {
    body: z.object({
      query: z
        .string()
        .superRefine((text, ctx) => {
          const problem = queryProblem(text);
          if (problem) ctx.addIssue({ code: "custom", message: problem });
        })
        .describe("E.g. { products(first: 5) { nodes { title } } }")
        .meta({ "x-widget": "multiline" }),
      variables: z.record(z.string(), z.unknown()).optional().describe('Values for $variables, e.g. {"id":"gid://shopify/Product/123"}').meta({ "x-widget": "json" }),
    }),
  },
};
