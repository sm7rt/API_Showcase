/** Turns the generator's input descriptions into Zod schemas (design §4 "Inputs"). */
import { z } from "zod";

export interface GeneratedInput {
  name: string;
  /** "savedSearchId" → "Saved search ID" (CORE-5.13) */
  label: string;
  /** Shopify's type, e.g. "ID". */
  type: string;
  kind: string;
  required?: boolean;
  values?: string[];
  help?: string;
  /** For kind "group". */
  fields?: GeneratedInput[];
}

/** SHOP-4.2 */
const PAGE_SIZE = z.number().int().min(1).max(100).default(20).describe("How many records to show at once (1–100)").meta({ title: "Records per page" });

const jsonField = { "x-widget": "json" };

function base(input: GeneratedInput): z.ZodType {
  switch (input.kind) {
    case "integer":
      return z.number().int();
    case "number":
      return z.number();
    case "boolean":
      return z.boolean();
    case "datetime":
      return z.iso.datetime({ offset: true });
    case "date":
      return z.iso.date({ error: "Enter a date like 2026-12-31" });
    case "enum":
      return z.enum(input.values as [string, ...string[]]);
    case "multiline":
      return z.string();
    case "group":
      return inputsSchema(input.fields ?? []);
    case "list":
      return z.array(z.unknown()).min(1);
    case "object":
      return z.record(z.string(), z.unknown());
    case "json":
      return z.unknown();
    default:
      return z.string().trim().min(1, { error: "This field is required" });
  }
}

const WIDGETS: Record<string, Record<string, unknown>> = {
  list: jsonField,
  object: jsonField,
  json: jsonField,
  multiline: { "x-widget": "multiline" },
  key: { "x-generate": "uuid" },
};

export function inputsSchema(inputs: GeneratedInput[]): z.ZodObject {
  return z.object(Object.fromEntries(inputs.map((i) => [i.name, inputSchema(i)])));
}

export function inputSchema(input: GeneratedInput): z.ZodType {
  if (input.name === "first") return PAGE_SIZE;
  let schema = base(input);
  if (!input.required) schema = schema.optional();
  if (input.help) schema = schema.describe(input.help);
  return schema.meta({ title: input.label, ...WIDGETS[input.kind] });
}
