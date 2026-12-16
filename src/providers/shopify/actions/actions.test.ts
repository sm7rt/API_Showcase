/** The Shopify catalog: coverage against the schema snapshot, requests, columns and links. */
import { Kind, parse, type SelectionSetNode } from "graphql";
import { describe, expect, it } from "vitest";
import snapshot from "../../../../specs/providers/shopify/operations.json";
import { buildRequest } from "@/core/build-request";
import type { ActionDef } from "@/core/provider";
import { fieldsOf, initialValues, toInput, type JsonSchema } from "@/lib/schema-form";
import { summarizeAction } from "@/server/handlers/actions";
import { GRAPHQL_PATH } from "../client";
import generated from "../generated.json";
import type { GeneratedInput } from "./inputs";
import { OVERRIDES } from "./overrides";
import { documentProblem } from "./raw";
import { shopifyActions } from ".";

const DELIVERED = ["A", "B"];
const ready = shopifyActions.filter((a) => a.graphql);
const action = (id: string) => shopifyActions.find((a) => a.id === id)!;

/** The operation a document runs, e.g. "products". */
function rootField(a: ActionDef) {
  const [operation, ...rest] = parse(a.graphql!).definitions;
  if (operation.kind !== Kind.OPERATION_DEFINITION || rest.length > 0) throw new Error(`${a.id}: one operation expected`);
  const field = operation.selectionSet.selections[0];
  if (field.kind !== Kind.FIELD) throw new Error(`${a.id}: field expected`);
  return { operation, field };
}

/** Whether a selection asks for a dot path, looking inside inline fragments too. */
function selects(set: SelectionSetNode | undefined, [key, ...rest]: string[]): boolean {
  if (key === undefined) return true;
  return (set?.selections ?? []).some((s) =>
    s.kind === Kind.INLINE_FRAGMENT
      ? selects(s.selectionSet, [key, ...rest])
      : s.kind === Kind.FIELD && s.name.value === key && selects(s.selectionSet, rest),
  );
}

describe("Shopify coverage", () => {
  const delivered = snapshot.operations.filter((o) => o.phase && DELIVERED.includes(o.phase));

  it("SHOP-3.1 SHOP-3.2 SHOP-3.5 has one action for each operation in a delivered phase, and no others", () => {
    expect(ready.map((a) => rootField(a).field.name.value).sort()).toEqual(delivered.map((o) => o.name).sort());
    expect(delivered).toHaveLength(760);
  });

  it("SHOP-3.2 SHOP-3.3 SHOP-3.4 reads run queries, and every mutation has the kind the snapshot gives it", () => {
    for (const a of ready) expect(a.kind === "read", a.id).toBe(rootField(a).operation.operation === "query");
    const kinds = new Map(delivered.map((o) => [o.name, o.kind]));
    for (const a of ready) expect(a.kind, a.id).toBe(kinds.get(rootField(a).field.name.value));
    const count = (kind: string) => ready.filter((a) => a.kind === kind).length;
    expect([count("read"), count("write"), count("destructive")]).toEqual([278, 315, 167]);
  });

  it("has a different name for every action", () => {
    const names = shopifyActions.map((a) => a.name.toLowerCase());
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  });

  it("SHOP-3.8 offers every action to every app", () => {
    expect(shopifyActions.filter((a) => a.availableTo)).toEqual([]);
  });

  it("uses the same API version as the snapshot, and no stale overrides", () => {
    expect(generated.apiVersion).toBe(snapshot.apiVersion);
    expect(Object.keys(OVERRIDES).filter((id) => !action(id))).toEqual([]);
  });
});

describe("Shopify requests", () => {
  it.each(ready.map((a) => [a.id, a] as const))("SHOP-7.1 %s sends its document and declares every input", (_, a) => {
    const summary = summarizeAction(a, { environment: "live", label: "", attributes: {} });
    const fields = fieldsOf(summary.params.body as JsonSchema | undefined);
    const typed = toInput(fields, initialValues(fields));
    const request = buildRequest(summary, { body: typed });
    expect(request).toEqual({ method: "POST", path: GRAPHQL_PATH, query: {}, body: { query: a.graphql, variables: typed } });

    const declared = new Map(rootField(a).operation.variableDefinitions?.map((v) => [v.variable.name.value, v.type.kind === Kind.NON_NULL_TYPE]));
    const paged = a.result?.pagination === "cursor";
    expect([...declared.keys()].sort()).toEqual([...fields.map((f) => f.name), ...(paged ? ["after"] : [])].sort());
    // The form must ask for whatever Shopify requires.
    const missing = fields.filter((f) => declared.get(f.name) && !f.required && f.default === undefined);
    expect(missing.map((f) => f.name)).toEqual([]);
  });

  it("SHOP-4.2 asks for 20 records and allows at most 100", () => {
    const body = action("products").params.body!;
    expect(body.parse({})).toEqual({ first: 20 });
    expect(body.safeParse({ first: 101 }).success).toBe(false);
    for (const a of ready.filter((x) => x.result?.pagination)) expect(a.params.body!.safeParse({ first: 101 }).success, a.id).toBe(false);
  });

  it("SHOP-3.9 every input has help, and ID inputs show the format", () => {
    const check = (at: string, input: GeneratedInput) => {
      // A group is a frame around fields that have their own help.
      if (input.kind !== "group") expect(input.help, at).toBeTruthy();
      if (input.type === "ID") expect(input.help, at).toContain("gid://shopify/");
      for (const f of input.fields ?? []) check(`${at}.${f.name}`, f);
    };
    for (const op of generated.operations as { id: string; inputs?: GeneratedInput[] }[]) {
      for (const input of op.inputs ?? []) check(`${op.id}.${input.name}`, input);
    }
  });

  it("CORE-5.13 gives inputs readable labels and keeps each input's help", () => {
    const body = summarizeAction(action("products"), { environment: "live", label: "", attributes: {} }).params.body as JsonSchema;
    const fields = fieldsOf(body);
    expect(fields.map((f) => f.label)).toEqual(["Records per page", "Reverse", "Sort key", "Query", "Saved search ID"]);
    expect(fields.every((f) => f.description)).toBe(true);
  });

  it("SHOP-3.6 leaves other resources out of a record's fields", () => {
    const order = rootField(action("order")).field.selectionSet;
    expect(selects(order, ["totalPriceSet", "shopMoney", "amount"])).toBe(true);
    for (const other of ["customer", "lineItems", "app"]) expect(selects(order, [other])).toBe(false);
    expect(selects(rootField(action("draft_order")).field.selectionSet, ["purchasingEntity", "displayName"])).toBe(false);
  });
});

describe("Shopify mutations", () => {
  const writes = ready.filter((a) => a.kind !== "read");
  const fields = (id: string) => fieldsOf(summarizeAction(action(id), { environment: "live", label: "", attributes: {} }).params.body as JsonSchema);

  it("SHOP-5.1 every mutation asks for its user errors", () => {
    for (const a of writes) {
      const asked = rootField(a).field.selectionSet!.selections.flatMap((s) => (s.kind === Kind.FIELD ? [s] : []));
      const errors = asked.find((s) => /userErrors$/i.test(s.name.value));
      expect(selects(errors?.selectionSet, ["message"]) && selects(errors?.selectionSet, ["field"]), a.id).toBe(true);
    }
  });

  it("SHOP-3.6 leaves the store out of a mutation's answer", () => {
    expect(writes.filter((a) => selects(rootField(a).field.selectionSet, ["shop"])).map((a) => a.id)).toEqual([]);
  });

  it("design §4 shows an input object as a group, and what it contains as JSON", () => {
    const [product] = fields("product_create");
    expect(product).toMatchObject({ name: "product", kind: "object" });
    const kind = (name: string) => product.fields!.find((f) => f.name === name)?.kind;
    expect([kind("title"), kind("status"), kind("giftCard"), kind("descriptionHtml"), kind("seo"), kind("tags")]).toEqual([
      "text", "enum", "boolean", "multiline", "json", "json",
    ]);
    const input = toInput([product], { product: { title: "Shirt", seo: '{"title":"S"}' } });
    expect(buildRequest(action("product_create"), { body: input }).body).toEqual({
      query: action("product_create").graphql,
      variables: { product: { title: "Shirt", seo: { title: "S" } } },
    });
  });

  it("SHOP-6.3 sends a new idempotency key where Shopify requires one", () => {
    const keyed = writes.filter((a) => a.graphql!.includes("@idempotent(key: $idempotencyKey)"));
    expect(keyed.map((a) => a.id).sort()).toEqual([
      "inventory_activate", "inventory_adjust_quantities", "inventory_set_quantities",
      "inventory_shipment_add_items", "inventory_shipment_create", "inventory_shipment_create_in_transit", "inventory_shipment_receive",
      "inventory_transfer_create", "inventory_transfer_create_as_ready_to_ship", "inventory_transfer_duplicate", "inventory_transfer_set_items",
      "location_activate", "location_deactivate", "refund_create",
    ]);
    for (const a of [...keyed, action("order_create_mandate_payment")]) {
      const key = fields(a.id).find((f) => f.name === "idempotencyKey");
      expect(key, a.id).toMatchObject({ required: true, generate: "uuid" });
    }
    const first = initialValues(fields("refund_create")).idempotencyKey;
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(initialValues(fields("refund_create")).idempotencyKey).not.toBe(first);
  });

  it("SHOP-6.2 masks every secret the user types", () => {
    const found: string[] = [];
    const look = (id: string, path: string, input: GeneratedInput) => {
      if (/token$|secret|password|^sessionId$|^encrypted/i.test(input.name)) found.push(`${id}:${path}`);
      for (const f of input.fields ?? []) look(id, `${path}.${f.name}`, f);
    };
    for (const op of generated.operations as { id: string; kind: string; inputs?: GeneratedInput[] }[]) {
      if (op.kind !== "read") for (const input of op.inputs ?? []) look(op.id, input.name, input);
    }
    const masked = writes.flatMap((a) => (a.sensitive ?? []).map((path) => `${a.id}:${path}`));
    expect(masked.sort()).toEqual([...found, "gift_card_create:input.code"].sort());
    expect(action("graphql.mutation").sensitive).toEqual(expect.arrayContaining(["variables.sessionId", "variables.input.sessionToken"]));
    // A path that doesn't exist in the form would mask nothing.
    for (const a of writes) {
      for (const path of a.sensitive ?? []) {
        const at = path.split(".").reduce<ReturnType<typeof fields> | undefined>((level, key) => {
          const field = level?.find((f) => f.name === key);
          return field && (field.fields ?? []);
        }, fields(a.id));
        expect(at, `${a.id}: ${path}`).toBeDefined();
      }
    }
  });

  it("SHOP-4.3 links the changed record only when its ID can't be another record's", () => {
    const link = (id: string) => action(id).result?.links?.[0]?.actionId;
    expect([link("product_update"), link("order_close"), link("customer_create")]).toEqual(["product", "order", "customer"]);
    expect(link("refund_create")).toBeUndefined();
  });
});

describe("Shopify results", () => {
  const lists = ready.filter((a) => a.result?.listPath);

  it("SHOP-4.1 every list path, column and pager matches what the query asks for", () => {
    for (const a of lists) {
      const { field } = rootField(a);
      const [data, name, at] = a.result!.listPath!.split(".");
      expect([data, name]).toEqual(["data", field.name.value]);
      if (a.result!.pagination) expect(selects(field.selectionSet, ["pageInfo", "endCursor"]), a.id).toBe(true);
      for (const c of a.result!.columns ?? []) {
        expect(selects(field.selectionSet, [...(at ? [at] : []), ...c.key.split(".")]), `${a.id}: ${c.key}`).toBe(true);
      }
    }
    // Lists of plain texts, such as product tags, have no columns.
    expect(lists.filter((a) => !a.result!.columns).map((a) => a.id).sort()).toMatchInlineSnapshot(`
      [
        "article_tags",
        "available_carrier_services",
        "discount_tags",
        "product_tags",
        "product_types",
        "product_vendors",
      ]
    `);
  });

  it("SHOP-4.3 links the main records to their Get actions", () => {
    const link = (id: string) => action(id).result?.links?.[0]?.actionId;
    expect(["products", "product_variants", "orders", "customers", "collections", "locations", "draft_orders"].map(link)).toEqual([
      "product", "product_variant", "order", "customer", "collection", "location", "draft_order",
    ]);
  });
});

describe("Run a GraphQL query or mutation", () => {
  const check = (query: string) => action("graphql.query").params.body!.safeParse({ query });

  it("SHOP-3.7 accepts one query, with its fragments and variables", () => {
    expect(check("{ shop { name } }").success).toBe(true);
    expect(check("query q($id: ID!) { product(id: $id) { ...P } } fragment P on Product { title }").success).toBe(true);
    const request = buildRequest(action("graphql.query"), { body: { query: "{ shop { name } }", variables: { a: 1 } } });
    expect(request.body).toEqual({ query: "{ shop { name } }", variables: { a: 1 } });
  });

  it.each([
    ["mutation { productDelete(input: {id: 1}) { deletedProductId } }", "Only queries"],
    ["query a { shop { name } } mutation b { x }", "Only queries"],
    ["# query\nmutation{x}", "Only queries"],
    ["subscription { x }", "Only queries"],
    ["query a { x } query b { y }", "exactly one query"],
    ["fragment P on Product { title }", "exactly one query"],
    ["{ shop { name }", "isn't valid GraphQL"],
    ["", "isn't valid GraphQL"],
  ])("SHOP-3.7 refuses %j", (text, words) => {
    expect(documentProblem(text, "query")).toContain(words);
    expect(check(text).success).toBe(false);
  });

  it("SHOP-3.7 runs one mutation as a destructive action, and nothing else", () => {
    const mutation = action("graphql.mutation");
    const accepts = (query: string) => mutation.params.body!.safeParse({ query }).success;
    expect(mutation.kind).toBe("destructive");
    expect(accepts("mutation { productDelete(input: {id: 1}) { deletedProductId } }")).toBe(true);
    expect(documentProblem("{ shop { name } }", "mutation")).toContain("Only mutations");
    expect(documentProblem("mutation a { x } mutation b { y }", "mutation")).toContain("exactly one mutation");
    for (const text of ["{ shop { name } }", "subscription { x }", "mutation a { x } mutation b { y }", ""]) expect(accepts(text), text).toBe(false);
  });
});
