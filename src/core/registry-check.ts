/**
 * Static checks on providers and their action catalogs (CORE-7.4).
 * Run by a test over the real registry, so a malformed action fails the build.
 */
import { z } from "zod";
import { pathPlaceholders } from "./build-request";
import type { ActionDef, Provider } from "./provider";

const PROVIDER_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ACTION_ID = /^[a-z0-9_]+(\.[a-z0-9_]+)*$/;

/** Returns a list of problems; empty means the provider is valid. */
export function checkProvider(provider: Provider): string[] {
  const problems: string[] = [];
  const at = (where: string, problem: string) => problems.push(`${provider.id}: ${where}: ${problem}`);

  if (!PROVIDER_ID.test(provider.id)) at("id", "must be lower-case letters, digits and dashes");

  if (provider.environments.length === 0) at("environments", "at least one is required");
  for (const id of duplicates(provider.environments.map((e) => e.id))) at("environments", `duplicate id "${id}"`);

  for (const name of duplicates(provider.credentialFields.map((f) => f.name))) {
    at("credentialFields", `duplicate name "${name}"`);
  }
  for (const field of provider.credentialFields) {
    if (field.type === "select" && !field.options?.length) at(`credentialFields.${field.name}`, "select needs options");
  }

  for (const id of duplicates(provider.actions.map((a) => a.id))) at("actions", `duplicate id "${id}"`);

  const byId = new Map(provider.actions.map((a) => [a.id, a]));
  for (const action of provider.actions) {
    for (const problem of checkAction(action, byId)) at(`action ${action.id}`, problem);
  }
  return problems;
}

/** Checks every provider, plus uniqueness of provider ids across the registry. */
export function checkRegistry(providers: readonly Provider[]): string[] {
  const problems = duplicates(providers.map((p) => p.id)).map((id) => `registry: duplicate provider id "${id}"`);
  for (const provider of providers) problems.push(...checkProvider(provider));
  return problems;
}

function checkAction(action: ActionDef, byId: Map<string, ActionDef>): string[] {
  const problems: string[] = [];
  if (!ACTION_ID.test(action.id)) problems.push("id must be dot-separated lower-case words");
  if (!action.name.trim()) problems.push("name is required");
  if (!action.category.trim()) problems.push("category is required");
  if (!action.path.startsWith("/")) problems.push('path must start with "/"');

  const { path, query, body } = action.params;
  for (const [where, schema] of [["path", path], ["query", query]] as const) {
    if (schema && !(schema instanceof z.ZodObject)) problems.push(`params.${where} must be z.object()`);
  }

  // Placeholders and path params must match both ways.
  const placeholders = new Set(pathPlaceholders(action.path));
  const pathKeys = new Set(path instanceof z.ZodObject ? Object.keys(path.shape) : []);
  for (const name of placeholders) {
    if (!pathKeys.has(name)) problems.push(`path placeholder {${name}} has no params.path entry`);
  }
  for (const name of pathKeys) {
    if (!placeholders.has(name)) problems.push(`params.path.${name} has no {${name}} in the path`);
  }

  // Schemas must convert to JSON Schema for form rendering (CORE-5.1).
  for (const [where, schema] of [["path", path], ["query", query], ["body", body]] as const) {
    if (!schema) continue;
    try {
      z.toJSONSchema(schema);
    } catch (error) {
      problems.push(`params.${where} cannot become JSON Schema: ${(error as Error).message}`);
    }
  }

  // CORE-5.14: a GraphQL body is the document plus the form's values, nothing else.
  if (action.graphql !== undefined) {
    if (action.method !== "POST") problems.push("graphql actions must use POST");
    if (action.fixedBody || action.extraBodyField || action.bodyEncoding) {
      problems.push("graphql can't be combined with fixedBody, extraBodyField or bodyEncoding");
    }
  }

  const result = action.result;
  if (result) {
    const listHints = result.listPath !== undefined || result.columns !== undefined || result.pagination !== undefined;
    // CORE-6.10: a read may be a query served over POST, so the kind decides, not the method.
    if (listHints && action.kind !== "read") problems.push("listPath, columns and pagination are only for read actions");
    if ((result.columns || result.pagination) && !result.listPath) problems.push("columns and pagination need listPath");
    for (const link of result.links ?? []) {
      const target = byId.get(link.actionId);
      if (!target) {
        problems.push(`link on "${link.field}" points to unknown action "${link.actionId}"`);
      } else if (target.graphql !== undefined) {
        // CORE-6.6: GraphQL has no path values, so the ID fills a variable.
        const { body } = target.params;
        if (!(body instanceof z.ZodObject) || !(link.param in body.shape)) {
          problems.push(`link on "${link.field}": "${link.actionId}" has no variable "${link.param}"`);
        }
      } else if (!pathPlaceholders(target.path).includes(link.param)) {
        problems.push(`link on "${link.field}": "${link.actionId}" has no path parameter "${link.param}"`);
      }
    }
  }
  return problems;
}

function duplicates(values: string[]): string[] {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const value of values) (seen.has(value) ? dupes : seen).add(value);
  return [...dupes];
}
