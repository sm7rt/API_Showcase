/** Run a GraphQL query or mutation (SHOP-3.7): for what the ready-made actions leave out. */
import { Kind, parse } from "graphql";
import { z } from "zod";
import type { ActionDef } from "@/core/provider";
import { GRAPHQL_PATH } from "../client";

const REFUSED = {
  query: "Only queries can run here, not mutations or subscriptions",
  mutation: "Only mutations can run here, not queries or subscriptions",
};

/** Why a text can't run as a read (or a write), or undefined when it can. Checked on the server, before Shopify is called. */
export function documentProblem(text: string, type: "query" | "mutation"): string | undefined {
  let operations;
  try {
    operations = parse(text).definitions.filter((d) => d.kind === Kind.OPERATION_DEFINITION);
  } catch (error) {
    return `This isn't valid GraphQL. ${(error as Error).message}`;
  }
  if (operations.some((o) => o.operation !== type)) return REFUSED[type];
  if (operations.length !== 1) return `Enter exactly one ${type}`;
  return undefined;
}

const documentField = (type: "query" | "mutation", example: string) =>
  z
    .string()
    .superRefine((text, ctx) => {
      const problem = documentProblem(text, type);
      if (problem) ctx.addIssue({ code: "custom", message: problem });
    })
    .describe(example)
    .meta({ title: type === "query" ? "Query" : "Mutation", "x-widget": "multiline" });

const variablesField = (help: string) =>
  z.record(z.string(), z.unknown()).optional().describe(help).meta({ "x-widget": "json" });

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
      query: documentField("query", "E.g. { products(first: 5) { nodes { title } } }"),
      variables: variablesField('Values for $variables, e.g. {"id":"gid://shopify/Product/123"}'),
    }),
  },
};

/** Always destructive, because the text can do anything. `secrets` are the inputs the ready-made mutations mask (SHOP-6.2). */
export const rawMutation = (secrets: string[]): ActionDef => ({
  id: "graphql.mutation",
  name: "Run a GraphQL mutation",
  description: "Write your own mutation, e.g. to clear a value with null or to choose the fields you get back. It can change or delete anything the app has access to.",
  category: "GraphQL",
  kind: "destructive",
  method: "POST",
  path: GRAPHQL_PATH,
  sensitive: secrets.map((path) => `variables.${path}`),
  params: {
    body: z.object({
      query: documentField("mutation", "Ask for userErrors, or a refused change looks like a success. Put secrets in the variables, because this text is kept in the history"),
      variables: variablesField('Values for $variables, e.g. {"product":{"id":"gid://shopify/Product/123","vendor":null}}'),
    }),
  },
});
