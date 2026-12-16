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

const PHASES = ["A", "B"];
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

/** Parts of a mutation's answer that are about another resource: the store itself. */
const LEAVE_OUT_OF_ANSWERS = new Set(["shop"]);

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

/** What a mutation returns: plain values, each returned record's plain fields, and its user errors. */
function selectPayload(type) {
  const out = [];
  for (const field of Object.values(type.getFields())) {
    if (!usable(field) || LEAVE_OUT_OF_ANSWERS.has(field.name)) continue;
    const named = getNamedType(field.type);
    if (isLeaf(named)) out.push(field.name);
    else if (/userErrors$/i.test(field.name)) {
      out.push(`${field.name} { ${["field", "message", "code"].filter((n) => named.getFields()[n]).join(" ")} }`);
    } else if (!isConnection(named)) out.push(`${field.name} ${select(named, 1) || "{ __typename }"}`);
  }
  return `{ ${out.join(" ")} }`;
}

/** Since 2026-04 Shopify refuses some mutations without a key in this directive. Only their description says so. */
const needsKey = (field) => /`@idempotent`/.test(field.description ?? "");
const KEY = "idempotencyKey";

/** An argument with a default may be left empty, so its variable can't be required even if the argument is. */
const variableType = (arg) => (isNonNullType(arg.type) && arg.default !== undefined ? arg.type.ofType : arg.type);

function documentFor(field, args, operation) {
  const type = getNamedType(field.type);
  let body = "";
  if (operation === "mutation") body = selectPayload(type);
  else if (isConnection(type)) {
    const node = connectionNode(type);
    const inner = isLeaf(node.type) ? "" : select(node.type, 1);
    body = `{ ${node.at} ${node.at === "edges" ? `{ node ${inner} }` : inner} pageInfo { hasNextPage endCursor } }`;
  } else if (!isLeaf(type)) body = select(type, 1) || "{ __typename }";
  // The cursor is a variable too, but the form doesn't show it.
  const all = field.args.some((a) => a.name === "after") ? [...args, field.args.find((a) => a.name === "after")] : args;
  const keyed = operation === "mutation" && needsKey(field);
  const variables = [...all.map((a) => `$${a.name}: ${variableType(a)}`), ...(keyed ? [`$${KEY}: String!`] : [])];
  const declared = variables.length > 0 ? `(${variables.join(", ")})` : "";
  const passed = all.length > 0 ? `(${all.map((a) => `${a.name}: $${a.name}`).join(", ")})` : "";
  const directive = keyed ? ` @idempotent(key: $${KEY})` : "";
  return print(parse(`${operation} ${field.name}${declared} { ${field.name}${passed}${directive} ${body} }`));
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

const recordNamed = (name) => {
  const guess = name[0].toUpperCase() + name.slice(1);
  return [guess, guess.replace(/s$/, ""), guess.replace(/ies$/, "y")].find((g) => isRecord(schema.getType(g)));
};

/** "productVariantsBulkCreate" → "ProductVariant": the record a mutation is about, when only a verb follows it. */
function recordOf(operation) {
  const parts = operation.split(/(?=[A-Z])/);
  for (let n = parts.length - 1; n > 0; n--) {
    const next = parts[n].toLowerCase();
    const found = (next === "bulk" || VERBS.has(next)) && recordNamed(parts.slice(0, n).join(""));
    if (found) return found;
  }
  return undefined;
}

/** "destinationLocation" → "Location": the longest end of an input's name that is a record. */
function recordAtEnd(word) {
  const parts = word.split(/(?=[A-Z])/);
  for (let n = 0; n < parts.length; n++) {
    const found = recordNamed(parts.slice(n).join(""));
    if (found) return found;
  }
  return undefined;
}

/** Where Shopify's input names and record names differ. */
const ID_TYPES = [
  [/^discountAutomatic\w*\.ids?$/, "DiscountAutomaticNode"],
  [/^discountCode\w*\.ids?$/, "DiscountCodeNode"],
  [/^discountBulkTags\w*\.ids$/, "DiscountNode"],
  [/^discount(Code)?RedeemCode\w*\.discountId$/, "DiscountCodeNode"],
  [/^theme\w*\.(id|themeId)$/, "OnlineStoreTheme"],
  [/^draftOrder(Bulk|Invoice)\w*\.ids?$/, "DraftOrder"],
  [/^subscription\w*\.contractId$/, "SubscriptionContract"],
  [/^subscription\w*\.draftId$/, "SubscriptionDraft"],
  [/^metafieldDefinition\w*\.definitionId$/, "MetafieldDefinition"],
  [/^customer\w*\.addressId$/, "MailingAddress"],
  [/^customerMerge\./, "Customer"],
  [/^orderInvoice\w*\.id$/, "Order"],
  [/^comment\w*\.id$/, "Comment"],
  [/\.parentTransactionId$/, "OrderTransaction"],
  [/\.variants?(Ids?|sIds|IdsToDelete|ToAssociate|ToDissociate)$/, "ProductVariant"],
  [/ByVariantId$/, "ProductVariant"],
  [/\.(origin|destination)Id$/, "Location"],
  [/^orderCreate\.userId$/, "StaffMember"],
  [/^product\w+\.category$/, "TaxonomyCategory"],
  [/^publishable\w+\.id$/, "Product"],
  [/^(tagsAdd|tagsRemove)\.id$/, "Product"],
];

/** The record type an ID argument is about, when the operation makes it clear. */
function idExample(field, arg, operation) {
  const type = getNamedType(field.type);
  const target = isConnection(type) ? connectionNode(type).type : type;
  const word = ID_ARG.exec(arg.name)?.[1];
  let guess;
  if (operation === "mutation") {
    guess = ID_TYPES.find(([at]) => at.test(`${field.name}.${arg.name}`))?.[1];
    guess ??= /^ids?$/.test(arg.name) ? recordOf(field.name) : recordAtEnd(word || arg.name.replace(/To[A-Z][a-z]+$/, ""));
  } else {
    guess = arg.name === "id" ? target.name : word && word[0].toUpperCase() + word.slice(1);
  }
  if (guess && isRecord(schema.getType(guess))) return `gid://shopify/${guess}/123`;
  return target.name === "Node" ? "gid://shopify/Product/123" : "gid://shopify/<Type>/123";
}

const fieldList = (type) =>
  Object.values(type.getFields()).filter((f) => !f.deprecationReason).map((f) => `${f.name} (${f.type})`).join(", ");

const KEY_HELP = "Shopify acts on a key only once: keep it to retry safely, change it to run again";

/** Texts with line breaks that aren't HTML. */
const LONG_TEXT = new Set(["bulkOperationRunQuery.query", "bulkOperationRunMutation.mutation"]);

/** Within a group: what identifies the record, what Shopify requires, other plain fields, then JSON. */
const formRank = (input) =>
  /^(id|title|name)$/.test(input.name) ? 0 : input.required ? 1 : ["list", "object", "json"].includes(input.kind) ? 3 : 2;

/** `operation`: "query" or "mutation". `groups`: an input object becomes a group of fields one level down, and JSON below that (design §4 "Inputs"). */
function inputFor(field, arg, { operation = "query", groups = false } = {}) {
  const required = isNonNullType(arg.type) && arg.default === undefined;
  const type = isNonNullType(arg.type) ? arg.type.ofType : arg.type;
  const named = getNamedType(type);
  const input = { name: arg.name, label: label(arg.name), type: named.name, ...(required ? { required } : {}) };
  let help = arg.name === "query" ? (searchHelp(arg.description) ?? firstSentence(arg.description)) : firstSentence(arg.description);
  const notes = [];

  if (isListType(type)) {
    input.kind = "list";
    notes.push(named.name === "ID" ? `A JSON list, e.g. ["${idExample(field, arg, operation)}"]` : named.name === "String" ? 'A JSON list, e.g. ["first", "second"]' : `A JSON list of ${named.name}${isInputObjectType(named) ? `, each with: ${fieldList(named)}` : ""}`);
    if (isEnumType(named)) notes.push(`Values: ${named.getValues().map((v) => v.name).join(", ")}`);
  } else if (isEnumType(named)) {
    input.kind = "enum";
    input.values = named.getValues().filter((v) => !v.deprecationReason).map((v) => v.name);
  } else if (isInputObjectType(named) && groups && !named.isOneOf) {
    input.kind = "group";
    input.fields = Object.values(named.getFields()).filter((f) => !f.deprecationReason).map((f) => inputFor(field, f, { operation })).sort((a, b) => formRank(a) - formRank(b));
  } else if (isInputObjectType(named)) {
    input.kind = "object";
    notes.push(`JSON. ${named.isOneOf ? "Fill in one of" : "Fields"}: ${fieldList(named)}`);
  } else if (arg.name === KEY) {
    input.kind = "key";
    notes.push(KEY_HELP);
  } else if (named.name === "HTML" || (named.name === "String" && /Html$|^(body|note)$/.test(arg.name)) || LONG_TEXT.has(`${field.name}.${arg.name}`)) {
    input.kind = "multiline";
  } else {
    input.kind = { Int: "integer", Float: "number", Boolean: "boolean", DateTime: "datetime", Date: "date", JSON: "json" }[named.name] ?? "text";
    if (named.name === "ID") notes.push(`Format: ${idExample(field, arg, operation)}`);
  }
  const note = defaultNote(arg);
  if (note && arg.name !== "first") notes.push(note);
  help = [help.replace(/\.$/, ""), ...notes].filter(Boolean).join(". ");
  if (help) input.help = help;
  return input;
}

// ---- Names, columns and links ----

const SPELLING = { id: "ID", ids: "IDs", url: "URL", api: "API", kyc: "KYC", pos: "POS", sku: "SKU", shopify: "Shopify", shopifyql: "ShopifyQL", sms: "SMS", paypal: "PayPal", html: "HTML", seo: "SEO" };
const words = (name) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(" ")
    .map((w) => SPELLING[w] ?? w)
    .join(" ");
const snake = (name) => name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();

/** Shopify puts the verb last or in the middle: productCreate, orderEditAddVariant. */
const VERBS = new Set(
  `accept acknowledge activate add adjust append apply approve assign begin cancel capture change charge close commit complete
  concatenate configure copy create credit deactivate debit decline delete destroy detach disable dispose duplicate edit enable
  expire extend fail generate get hold install join leave make mark merge move open opt pause pin process publish purchase
  receive register reject release remove reopen reorder replace report request reroute reschedule resolve revoke run search send
  set skip split submit sync toggle uninstall unpin unpublish unskip update upsert void calculate preview`.split(/\s+/),
);

/** Verbs that are also nouns, so an earlier verb wins: "fulfillmentOrderReleaseHold". */
const ALSO_NOUNS = new Set(["request", "hold", "search", "edit"]);

/** Shopify's word order, e.g. "discount automatic basic", in plain English. */
const subjectWords = (text) =>
  text
    .replace(/^discount (automatic|code)(?: (app|basic|bxgy|free shipping))?$/, (_, how, what) =>
      [{ bxgy: "buy X get Y" }[what] ?? what, how === "code" ? "discount code" : "automatic discount"].filter(Boolean).join(" "),
    )
    .replace("whats app", "WhatsApp")
    .replace("pub sub", "Pub/Sub");

/** "productVariantsBulkCreate" → "Bulk create product variants", "orderEditAddVariant" → "Add variant (order edit)". */
function mutationName(name) {
  const raw = words(name).split(" ");
  const bulk = raw.includes("bulk") && !raw.join(" ").startsWith("bulk operation");
  const parts = bulk ? raw.filter((w) => w !== "bulk") : raw;
  const last = parts.length - 1;
  const first = parts.findIndex((w) => VERBS.has(w) && !ALSO_NOUNS.has(w));
  const at = VERBS.has(parts[last]) && (first < 0 || !ALSO_NOUNS.has(parts[last])) ? last : first;
  const subject = subjectWords(parts.slice(0, at < 0 ? undefined : at).join(" "));
  const rest = at < 0 ? "" : parts.slice(at + 1).join(" ");
  const verb = `${bulk ? "bulk " : ""}${at < 0 ? "" : parts[at]}`;
  const text = [verb, rest || subject].filter(Boolean).join(" ") + (rest && subject ? ` (${subject})` : "");
  return text[0].toUpperCase() + text.slice(1);
}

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

/** The Get action for the one record a mutation returns. With several kinds, an `id` could be any of them. */
function changedRecord(field) {
  const types = new Set(
    Object.values(getNamedType(field.type).getFields())
      .filter((f) => usable(f) && !LEAVE_OUT_OF_ANSWERS.has(f.name))
      .map((f) => getNamedType(f.type))
      .filter((t) => !isLeaf(t) && (isRecord(t) || isInterfaceType(t) || isUnionType(t)))
      .map((t) => t.name),
  );
  return types.size === 1 ? getters.get([...types][0]) : undefined;
}

// ---- Output ----

const problems = [];
const operations = [];
for (const op of snapshot.operations) {
  if (!PHASES.includes(op.phase)) continue;
  const isMutation = op.type === "mutation";
  const field = (isMutation ? schema.getMutationType() : schema.getQueryType()).getFields()[op.name];
  if (!field) {
    problems.push(`${op.name}: not in the schema`);
    continue;
  }
  const args = field.args.filter((a) => !a.deprecationReason && !HIDDEN_ARGS.has(a.name));
  const document = documentFor(field, args, op.type);
  for (const e of validate(schema, parse(document))) problems.push(`${op.name}: ${e.message}`);

  const entry = { operation: op.name, id: snake(op.name), name: isMutation ? mutationName(op.name) : nameFor(field), description: plain(op.summary), category: op.category, kind: op.kind, document };
  const inputs = args.map((a) => inputFor(field, a, { operation: op.type, groups: isMutation }));
  if (isMutation && needsKey(field)) {
    inputs.push({ name: KEY, label: label(KEY), type: "String", required: true, kind: "key", help: KEY_HELP });
  }
  if (inputs.length > 0) entry.inputs = inputs;
  if (isMutation) {
    const record = changedRecord(field);
    if (record) entry.link = record;
    operations.push(entry);
    continue;
  }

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
