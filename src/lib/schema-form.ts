/**
 * Schema-driven forms (CORE-5.1–5.3): JSON Schema → field specs, form values →
 * typed input, and browser-side validation with Ajv. Pure, so it is unit tested.
 * See specs/core/design.md §6.
 */
import Ajv2020, { type ErrorObject, type ValidateFunction } from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { isFileValue, type FileValue } from "@/core/files";

export type JsonSchema = {
  type?: string | string[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean | JsonSchema;
  enum?: unknown[];
  format?: string;
  title?: string;
  description?: string;
  default?: unknown;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  anyOf?: JsonSchema[];
  oneOf?: JsonSchema[];
  "x-unit"?: string;
  "x-widget"?: string;
  [key: string]: unknown;
};

export type FieldKind =
  | "text"
  | "multiline"
  | "integer"
  | "number"
  | "boolean"
  | "enum"
  | "datetime"
  | "keyvalue"
  | "object"
  | "json"
  | "file";

export interface FieldSpec {
  /** Key in the parent object, e.g. "created_at.gte". */
  name: string;
  label: string;
  kind: FieldKind;
  required: boolean;
  description?: string;
  default?: unknown;
  enumValues?: string[];
  minimum?: number;
  maximum?: number;
  /** "cents" shows a currency hint (FINIX-3.5). */
  unit?: string;
  /** For kind "object". */
  fields?: FieldSpec[];
  /** "uuid": prefill with a new random UUID (x-generate). */
  generate?: "uuid";
}

/** What a field holds while the user edits it. */
export type FieldValue = string | boolean | { key: string; value: string }[] | FileValue | FormValues | undefined;
export interface FormValues {
  [name: string]: FieldValue;
}

const MAX_DEPTH = 2;

/** CORE-5.1: one FieldSpec per property, in schema order. A schema title becomes the label (CORE-5.13). */
export function fieldsOf(schema: JsonSchema | undefined, depth = 0): FieldSpec[] {
  if (!schema?.properties) return [];
  const required = new Set(schema.required ?? []);
  return Object.entries(schema.properties).map(([name, prop]) => fieldOf(name, prop, required.has(name), depth));
}

function fieldOf(name: string, prop: JsonSchema, required: boolean, depth: number): FieldSpec {
  const base: FieldSpec = { name, label: prop.title || labelFor(name), kind: "json", required };
  if (prop.description) base.description = prop.description;
  if (prop.default !== undefined) base.default = prop.default;
  if (typeof prop["x-unit"] === "string") base.unit = prop["x-unit"];
  if (typeof prop.minimum === "number") base.minimum = prop.minimum;
  if (typeof prop.maximum === "number") base.maximum = prop.maximum;
  if (prop["x-generate"] === "uuid") base.generate = "uuid";

  if (prop["x-widget"] === "file") return { ...base, kind: "file" };
  if (prop["x-widget"] === "multiline") return { ...base, kind: "multiline" };
  if (prop["x-widget"] === "json" || prop.anyOf || prop.oneOf) return base;
  if (Array.isArray(prop.enum) && prop.enum.every((v) => typeof v === "string")) {
    return { ...base, kind: "enum", enumValues: prop.enum as string[] };
  }
  switch (prop.type) {
    case "string":
      return { ...base, kind: prop.format === "date-time" ? "datetime" : "text" };
    case "integer":
      return { ...base, kind: "integer" };
    case "number":
      return { ...base, kind: "number" };
    case "boolean":
      return { ...base, kind: "boolean" };
    case "object": {
      const extra = prop.additionalProperties;
      if (!prop.properties && typeof extra === "object" && extra.type === "string") return { ...base, kind: "keyvalue" };
      if (prop.properties && depth < MAX_DEPTH) return { ...base, kind: "object", fields: fieldsOf(prop, depth + 1) };
      return base;
    }
    default:
      return base;
  }
}

const ACRONYMS: Record<string, string> = { id: "ID", url: "URL" };

/** "created_at.gte" → "Created at (from)", "merchant_id" → "Merchant ID", "line1" → "Line 1". */
export function labelFor(name: string): string {
  const suffix = name.endsWith(".gte") ? " (from)" : name.endsWith(".lte") ? " (to)" : "";
  const core = name.replace(/\.(gte|lte)$/, "").split(".").pop()!;
  const words = core
    .split("_")
    .filter(Boolean)
    .map((w) => ACRONYMS[w] ?? w.replace(/^([a-z]+)(\d+)$/, "$1 $2"));
  const text = words.join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1) + suffix;
}

/** Initial values: defaults where the schema gives them, else empty. */
export function initialValues(fields: FieldSpec[], prefill: Record<string, string> = {}): FormValues {
  const values: FormValues = {};
  for (const f of fields) {
    if (prefill[f.name] !== undefined) values[f.name] = prefill[f.name];
    else if (f.generate === "uuid") values[f.name] = crypto.randomUUID();
    else if (f.kind === "object") values[f.name] = initialValues(f.fields ?? []);
    else if (f.kind === "keyvalue") values[f.name] = [];
    else if (f.kind === "boolean" && f.required) values[f.name] = f.default === true;
    else if (f.default !== undefined && typeof f.default !== "object") values[f.name] = String(f.default);
    else values[f.name] = undefined;
  }
  return values;
}

export class InputError extends Error {
  constructor(public readonly field: string, message: string) {
    super(message);
  }
}

/**
 * Converts form values to the typed object the API expects. Empty optional
 * fields are left out. Throws InputError for text that cannot be parsed.
 */
export function toInput(fields: FieldSpec[], values: FormValues, path = ""): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const key = path ? `${path}.${f.name}` : f.name;
    const value = convert(f, values[f.name], key);
    if (value !== undefined) out[f.name] = value;
  }
  return out;
}

function convert(f: FieldSpec, raw: FieldValue, key: string): unknown {
  if (f.kind === "object") {
    const nested = toInput(f.fields ?? [], (raw as FormValues) ?? {}, key);
    return Object.keys(nested).length > 0 || f.required ? nested : undefined;
  }
  if (f.kind === "file") return isFileValue(raw) ? raw : undefined;
  if (f.kind === "keyvalue") {
    const pairs = ((raw as { key: string; value: string }[]) ?? []).filter((p) => p.key.trim());
    return pairs.length > 0 ? Object.fromEntries(pairs.map((p) => [p.key.trim(), p.value])) : undefined;
  }
  if (f.kind === "boolean") {
    if (typeof raw === "boolean") return raw;
    return raw === "true" ? true : raw === "false" ? false : undefined;
  }
  if (typeof raw !== "string" || raw.trim() === "") return undefined;
  // CORE-5.12: sent as typed, with its indentation and line breaks.
  if (f.kind === "multiline") return raw;
  const text = raw.trim();
  switch (f.kind) {
    case "integer":
    case "number": {
      const n = Number(text);
      if (!Number.isFinite(n)) throw new InputError(key, "must be a number");
      return n;
    }
    case "datetime": {
      const date = new Date(text);
      if (Number.isNaN(date.getTime())) throw new InputError(key, "must be a date and time");
      return date.toISOString();
    }
    case "json":
      try {
        return JSON.parse(text);
      } catch {
        throw new InputError(key, "must be valid JSON");
      }
    default:
      return text;
  }
}

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
const compiled = new WeakMap<JsonSchema, ValidateFunction>();

/** CORE-5.3: validates typed input against its JSON Schema; errors keyed like the server's ("query.limit"). */
export function validate(schema: JsonSchema, input: unknown, prefix: string): Record<string, string[]> {
  let check = compiled.get(schema);
  if (!check) {
    // Zod stamps a $schema URL; Ajv2020 already knows the draft.
    const copy = { ...schema };
    delete copy.$schema;
    check = ajv.compile(copy);
    compiled.set(schema, check);
  }
  if (check(input)) return {};
  const fields: Record<string, string[]> = {};
  for (const error of check.errors ?? []) {
    const key = [prefix, ...errorPath(error)].filter(Boolean).join(".");
    (fields[key] ??= []).push(error.message ?? "is invalid");
  }
  return fields;
}

function errorPath(error: ErrorObject): string[] {
  const parts = error.instancePath.split("/").slice(1).map((p) => p.replace(/~1/g, "/").replace(/~0/g, "~"));
  if (error.keyword === "required") parts.push(String((error.params as { missingProperty: string }).missingProperty));
  return parts;
}

/** FINIX-3.5: 1050 → "$10.50". */
export function formatCents(value: unknown, currency = "USD"): string | undefined {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(n)) return undefined;
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(n / 100);
  } catch {
    return (n / 100).toFixed(2);
  }
}
