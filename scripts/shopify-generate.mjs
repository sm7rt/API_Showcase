/**
 * Writes src/providers/shopify/generated.json from Shopify's public Admin GraphQL schema
 * (SHOP-3.6, 7.2). See specs/providers/shopify/design.md §4.
 *
 *   node scripts/shopify-generate.mjs [schema.json]
 *
 * Without a file it downloads the schema, which needs no credentials. A file must hold
 * the `data` of an introspection query. Every document is validated before anything is written.
 */
import { readFile, writeFile } from "node:fs/promises";
import {
  buildClientSchema,
  getIntrospectionQuery,
  getNamedType,
  isEnumType,
  isInputObjectType,
  isInterfaceType,
  isListType,
  isNonNullType,
  isObjectType,
  isScalarType,
  isUnionType,
  parse,
  print,
  validate,
} from "graphql";

const PHASES = ["A"];
const root = new URL("../", import.meta.url);
const snapshot = JSON.parse(await readFile(new URL("specs/providers/shopify/operations.json", root), "utf8"));
const schema = buildClientSchema(await loadSchema(process.argv[2]), {
  // Shopify deprecates a few fields that its interfaces keep, which the library rejects as a schema.
  assumeValid: true,
});

/** Arguments the pager sets or that page backwards. */
const HIDDEN_ARGS = new Set(["last", "before", "after"]);

/** Plain fields that probably need another access scope than the record itself (design §4). */
const LEAVE_OUT = new Set(["resourcePublicationsCount", "availablePublicationsCount", "sellingPlanGroupsCount", "feedback"]);

/** Types without plain fields of their own. */
const FIXED_SELECTION = {
  CollectionConditionsSourcesByApp: "{ app { id title } }",
};

async function loadSchema(file) {
  if (file) return JSON.parse(await readFile(file, "utf8"));
  const res = await fetch(snapshot.source, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: getIntrospectionQuery({ inputValueDeprecation: true }) }),
  });
  if (!res.ok) throw new Error(`Schema download failed: HTTP ${res.status}`);
  return (await res.json()).data;
}

const isLeaf = (type) => isScalarType(type) || isEnumType(type);
const isConnection = (type) => isObjectType(type) && type.name.endsWith("Connection");
const isMoney = (type) => type.name === "MoneyBag" || type.name === "MoneyV2";
/** Has an ID of its own, so it may need its own access scope. */
const isRecord = (type) => isObjectType(type) && !!type.getFields().id && !type.getFields().id.deprecationReason;
const usable = (field) =>
  !field.deprecationReason && field.args.every((a) => !isNonNullType(a.type) || a.default !== undefined);

/** A record's plain fields, and value objects without an ID `depth` levels down. */
function select(type, depth) {
  if (type.name === "MoneyV2") return "{ amount currencyCode }";
  if (type.name === "MoneyBag") return "{ shopMoney { amount currencyCode } }";
  if (FIXED_SELECTION[type.name]) return FIXED_SELECTION[type.name];
  if (isUnionType(type)) return selectUnion(type);
  const out = isInterfaceType(type) ? ["__typename"] : [];
  for (const field of Object.values(type.getFields())) {
    if (!usable(field) || LEAVE_OUT.has(field.name)) continue;
    const named = getNamedType(field.type);
    if (isLeaf(named)) out.push(field.name);
    else if (isMoney(named)) out.push(`${field.name} ${select(named, 0)}`);
    else if (depth > 0 && !isConnection(named) && !isRecord(named) && !isInterfaceType(named)) {
      const inner = isUnionType(named) ? selectUnion(named, { records: false }) : select(named, depth - 1);
      if (inner) out.push(`${field.name} ${inner}`);
    }
  }
  return out.length > 0 ? `{ ${out.join(" ")} }` : "";
}

/** Each member's plain fields. GraphQL refuses one name with two types, so those are left out. */
function selectUnion(type, { records = true } = {}) {
  const types = new Map();
  const possible = type.getTypes().filter((member) => records || !isRecord(member));
  for (const member of possible) {
    for (const f of Object.values(member.getFields())) {
      if (!usable(f) || !isLeaf(getNamedType(f.type))) continue;
      types.set(f.name, (types.get(f.name) ?? new Set()).add(String(f.type)));
    }
  }
  const members = possible.flatMap((member) => {
    const names = Object.values(member.getFields())
      .filter((f) => types.get(f.name)?.size === 1 && usable(f))
      .map((f) => f.name);
    return names.length > 0 ? [`... on ${member.name} { ${names.join(" ")} }`] : [];
  });
  return `{ __typename ${members.join(" ")} }`;
}

function connectionNode(type) {
  const { nodes, edges } = type.getFields();
  return nodes
    ? { at: "nodes", type: getNamedType(nodes.type) }
    : { at: "edges", type: getNamedType(getNamedType(edges.type).getFields().node.type) };
}

function documentFor(field, args) {
  const type = getNamedType(field.type);
  let body = "";
  if (isConnection(type)) {
    const node = connectionNode(type);
    const inner = isLeaf(node.type) ? "" : select(node.type, 1);
    body = `{ ${node.at} ${node.at === "edges" ? `{ node ${inner} }` : inner} pageInfo { hasNextPage endCursor } }`;
  } else if (!isLeaf(type)) body = select(type, 1) || "{ __typename }";
  // The cursor is a variable too, but the form doesn't show it.
  const all = field.args.some((a) => a.name === "after") ? [...args, field.args.find((a) => a.name === "after")] : args;
  const declared = all.length > 0 ? `(${all.map((a) => `$${a.name}: ${a.type}`).join(", ")})` : "";
  const passed = all.length > 0 ? `(${all.map((a) => `${a.name}: $${a.name}`).join(", ")})` : "";
  return print(parse(`query ${field.name}${declared} { ${field.name}${passed} ${body} }`));
}

// ---- Help text ----

const plain = (text) =>
  (text ?? "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[`*]/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function firstSentence(text, max = 180) {
  const sentence = plain(text).split(/(?<=[.!?])\s/)[0];
  return sentence.length > max ? `${sentence.slice(0, max - 1).trimEnd()}…` : sentence;
}

/** Search arguments document their filters as a table: name | type | … | example. */
function searchHelp(description) {
  const rows = (description ?? "").split("\n").filter((l) => /^\| \w/.test(l) && !/^\| name /.test(l));
  const names = rows.map((r) => r.split("|")[1].trim()).filter((n) => n !== "default");
  if (names.length === 0) return undefined;
  const example = rows.map((r) => /- `([a-z_]+:[^`]+)`/.exec(r)?.[1]).find(Boolean);
  const shown = names.slice(0, 12).join(", ");
  return `Search text or filters${example ? `, e.g. ${example}` : ""}. Filters: ${shown}${names.length > 12 ? " and more" : ""}`;
}

/** A default worth mentioning. `false`, `null` and nested values are what an empty field means anyway. */
function defaultNote(arg) {
  const literal = arg.default?.literal;
  return literal && ["EnumValue", "IntValue", "StringValue"].includes(literal.kind) ? `Default: ${literal.value}` : "";
}

const ID_ARG = /^(.*?)Ids?$/;

/** The record type an ID argument is about, when the operation makes it clear. */
function idExample(field, arg) {
  const type = getNamedType(field.type);
  const target = isConnection(type) ? connectionNode(type).type : type;
  const word = ID_ARG.exec(arg.name)?.[1];
  const guess = arg.name === "id" ? target.name : word && word[0].toUpperCase() + word.slice(1);
  const known = guess && schema.getType(guess);
  if (isObjectType(known) && known.getFields().id) return `gid://shopify/${guess}/123`;
  return target.name === "Node" ? "gid://shopify/Product/123" : "gid://shopify/<Type>/123";
}

function inputFor(field, arg) {
  const required = isNonNullType(arg.type) && arg.default === undefined;
  const type = isNonNullType(arg.type) ? arg.type.ofType : arg.type;
  const named = getNamedType(type);
  const input = { name: arg.name, label: label(arg.name), type: named.name, ...(required ? { required } : {}) };
  let help = arg.name === "query" ? (searchHelp(arg.description) ?? firstSentence(arg.description)) : firstSentence(arg.description);
  const notes = [];

  if (isListType(type)) {
    input.kind = "list";
    notes.push(named.name === "ID" ? `A JSON list, e.g. ["${idExample(field, arg)}"]` : `A JSON list of ${named.name}`);
    if (isEnumType(named)) notes.push(`Values: ${named.getValues().map((v) => v.name).join(", ")}`);
  } else if (isEnumType(named)) {
    input.kind = "enum";
    input.values = named.getValues().filter((v) => !v.deprecationReason).map((v) => v.name);
  } else if (isInputObjectType(named)) {
    input.kind = "object";
    const inner = Object.values(named.getFields()).filter((f) => !f.deprecationReason);
    const oneOf = named.isOneOf ? "Fill in one of" : "Fields";
    notes.push(`JSON. ${oneOf}: ${inner.map((f) => `${f.name} (${f.type})`).join(", ")}`);
  } else {
    input.kind = { Int: "integer", Float: "number", Boolean: "boolean", DateTime: "datetime", Date: "date", JSON: "json" }[named.name] ?? "text";
    if (named.name === "ID") notes.push(`Format: ${idExample(field, arg)}`);
  }
  const note = defaultNote(arg);
  if (note && arg.name !== "first") notes.push(note);
  help = [help.replace(/\.$/, ""), ...notes].filter(Boolean).join(". ");
  if (help) input.help = help;
  return input;
}

// ---- Names, columns and links ----

const SPELLING = { id: "ID", ids: "IDs", url: "URL", api: "API", kyc: "KYC", pos: "POS", sku: "SKU", shopify: "Shopify", shopifyql: "ShopifyQL" };
const words = (name) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(" ")
    .map((w) => SPELLING[w] ?? w)
    .join(" ");
const snake = (name) => name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();

function nameFor(field) {
  const text = words(field.name);
  if (field.name.endsWith("Count")) return `Count ${words(field.name.slice(0, -5))}`;
  const type = isNonNullType(field.type) ? field.type.ofType : field.type;
  return `${isConnection(getNamedType(type)) || isListType(type) ? "List" : "Get"} ${text}`;
}

const COLUMNS = [
  "id", "name", "title", "displayName", "handle", "code", "key", "type", "topic", "status", "state", "email", "locale", "sku",
  "price", "totalPriceSet", "amount", "currencyCode", "enabled", "active", "isActive", "createdAt", "updatedAt",
];

/** SHOP-4.1: up to six plain fields, the most telling first. Hand-picked ones are in overrides.ts. */
function columnsFor(type) {
  if (isLeaf(type)) return undefined;
  if (isUnionType(type)) return [["__typename", "Type"]];
  const fields = type.getFields();
  const leaf = (n) => fields[n] && usable(fields[n]) && isLeaf(getNamedType(fields[n].type)) && !isListType(fields[n].type);
  const picked = COLUMNS.filter(leaf);
  for (const n of Object.keys(fields)) if (picked.length < 4 && leaf(n) && !picked.includes(n)) picked.push(n);
  const chosen = isInterfaceType(type) ? ["__typename", ...picked] : picked;
  if (chosen.length === 0) return undefined;
  return chosen.slice(0, 6).map((n) => [n, n === "__typename" ? "Type" : label(n)]);
}

const label = (name) => {
  const text = words(name);
  return text[0].toUpperCase() + text.slice(1);
};

/** Record type → the query that fetches one by `id` (SHOP-4.3). */
const getters = new Map();
for (const op of snapshot.operations) {
  if (op.type !== "query" || !PHASES.includes(op.phase)) continue;
  const field = schema.getQueryType().getFields()[op.name];
  const type = getNamedType(field.type);
  const byId = field.args.some((a) => a.name === "id" && !a.deprecationReason && getNamedType(a.type).name === "ID");
  const needsMore = field.args.some((a) => a.name !== "id" && isNonNullType(a.type) && a.default === undefined);
  if (isObjectType(type) && type.getFields().id && byId && !needsMore && !getters.has(type.name)) {
    getters.set(type.name, snake(op.name));
  }
}

// ---- Output ----

const problems = [];
const operations = [];
for (const op of snapshot.operations) {
  if (!PHASES.includes(op.phase)) continue;
  const field = schema.getQueryType().getFields()[op.name];
  if (!field) {
    problems.push(`${op.name}: not in the schema`);
    continue;
  }
  const args = field.args.filter((a) => !a.deprecationReason && !HIDDEN_ARGS.has(a.name));
  const document = documentFor(field, args);
  for (const e of validate(schema, parse(document))) problems.push(`${op.name}: ${e.message}`);

  const entry = { operation: op.name, id: snake(op.name), name: nameFor(field), description: plain(op.summary), category: op.category, kind: op.kind, document };
  if (args.length > 0) entry.inputs = args.map((a) => inputFor(field, a));

  const type = getNamedType(field.type);
  const unwrapped = isNonNullType(field.type) ? field.type.ofType : field.type;
  if (isConnection(type)) {
    const node = connectionNode(type);
    const prefix = node.at === "edges" ? "node." : "";
    const columns = columnsFor(node.type)?.map(([k, l]) => [prefix + k, l]);
    entry.list = { at: `data.${op.name}.${node.at}`, paged: true, ...(columns ? { columns } : {}) };
    if (getters.has(node.type.name)) entry.link = getters.get(node.type.name);
  } else if (isListType(unwrapped)) {
    const columns = columnsFor(type);
    entry.list = { at: `data.${op.name}`, ...(columns ? { columns } : {}) };
    if (getters.has(type.name)) entry.link = getters.get(type.name);
  }
  operations.push(entry);
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
const out = new URL("src/providers/shopify/generated.json", root);
await writeFile(out, `${JSON.stringify({ apiVersion: snapshot.apiVersion, operations }, null, 1)}\n`);
console.log(`${operations.length} operations written, all valid against the ${snapshot.apiVersion} schema.`);
