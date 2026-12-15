/**
 * Request building for every Finix action (FINIX-6.1), plus catalog-wide rules.
 * Each case is the input a user would enter and the exact request Finix gets.
 */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { buildRequest } from "@/core/build-request";
import type { ActionDef, ActionInput } from "@/core/provider";
import { finixActions } from ".";

function action(id: string): ActionDef {
  const found = finixActions.find((a) => a.id === id);
  if (!found) throw new Error(`no action ${id}`);
  return found;
}

/** Validates input with the action's schemas, as the execute route does, then builds. */
function build(id: string, input: ActionInput = {}) {
  const a = action(id);
  return buildRequest(a, {
    path: a.params.path?.parse(input.path ?? {}) as Record<string, unknown> | undefined,
    query: a.params.query?.parse(input.query ?? {}) as Record<string, unknown> | undefined,
    body: a.params.body?.parse(input.body),
  });
}

/** The field errors the execute route would return for this body. */
function bodyErrors(id: string, body: unknown) {
  const parsed = action(id).params.body!.safeParse(body);
  return parsed.success ? [] : parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
}

describe("Finix read actions: transfers and authorizations", () => {
  it("FINIX-3.1 FINIX-3.3 transfers.list sends limit and filters", () => {
    expect(build("transfers.list")).toEqual({ method: "GET", path: "/transfers", query: { limit: "20" } });
    expect(
      build("transfers.list", {
        query: { limit: 5, state: "SUCCEEDED", type: "DEBIT", "created_at.gte": "2026-12-01T00:00:00Z" },
      }).query,
    ).toEqual({ limit: "5", state: "SUCCEEDED", type: "DEBIT", "created_at.gte": "2026-12-01T00:00:00Z" });
  });

  it("FINIX-3.1 transfers.get and reversals fill the transfer ID", () => {
    expect(build("transfers.get", { path: { transfer_id: "TR1" } }).path).toBe("/transfers/TR1");
    expect(build("transfers.reversals.list", { path: { transfer_id: "TR1" } })).toEqual({
      method: "GET",
      path: "/transfers/TR1/reversals",
      query: { limit: "20" },
    });
  });

  it("FINIX-3.1 authorizations.list sends is_void as a string", () => {
    expect(build("authorizations.list", { query: { is_void: false } }).query).toEqual({ limit: "20", is_void: "false" });
    expect(build("authorizations.get", { path: { authorization_id: "AU1" } }).path).toBe("/authorizations/AU1");
  });

  it("rejects an unknown state", () => {
    expect(() => build("transfers.list", { query: { state: "DONE" } })).toThrow();
  });
});

/** [action id, user input, expected path, expected query] */
type Case = [string, ActionInput, string, Record<string, string>];
const L = { limit: "20" };

describe.each<[string, Case[]]>([
  [
    "identities, merchants, verifications (task F2.2)",
    [
      ["identities.list", {}, "/identities", L],
      ["identities.get", { path: { identity_id: "ID1" } }, "/identities/ID1", {}],
      ["identities.merchants.list", { path: { identity_id: "ID1" } }, "/identities/ID1/merchants", L],
      ["merchants.list", { query: { limit: 3 } }, "/merchants", { limit: "3" }],
      ["merchants.get", { path: { merchant_id: "MU1" } }, "/merchants/MU1", {}],
      ["merchants.verifications.list", { path: { merchant_id: "MU1" } }, "/merchants/MU1/verifications", L],
      ["verifications.list", {}, "/verifications", L],
    ],
  ],
  [
    "payment instruments, settlements, disputes (task F2.3)",
    [
      ["payment_instruments.list", { query: { type: "PAYMENT_CARD" } }, "/payment_instruments", { ...L, type: "PAYMENT_CARD" }],
      ["payment_instruments.get", { path: { payment_instrument_id: "PI1" } }, "/payment_instruments/PI1", {}],
      ["settlements.list", { query: { status: "APPROVED" } }, "/settlements", { ...L, status: "APPROVED" }],
      ["settlements.get", { path: { settlement_id: "ST1" } }, "/settlements/ST1", {}],
      ["settlements.funding_transfers.list", { path: { settlement_id: "ST1" } }, "/settlements/ST1/funding_transfers", L],
      ["disputes.list", { query: { state: "PENDING" } }, "/disputes", { ...L, state: "PENDING" }],
      ["disputes.get", { path: { dispute_id: "DI1" } }, "/disputes/DI1", {}],
    ],
  ],
  [
    "webhooks, fees, subscriptions, balances, users, split transfers, attempts (task F2.4)",
    [
      ["webhooks.list", {}, "/webhooks", L],
      ["webhooks.get", { path: { webhook_id: "WH1" } }, "/webhooks/WH1", {}],
      ["fees.list", { query: { linked_to: "TR1" } }, "/fees", { ...L, linked_to: "TR1" }],
      ["fees.get", { path: { fee_id: "FE1" } }, "/fees/FE1", {}],
      ["subscriptions.list", {}, "/subscriptions", L],
      ["subscriptions.get", { path: { subscription_id: "subscription_1" } }, "/subscriptions/subscription_1", {}],
      ["subscription_plans.list", {}, "/subscription_plans", L],
      ["balances.list", {}, "/balances", L],
      ["balances.entries.list", { path: { balance_id: "balance_1" } }, "/balances/balance_1/balance_entries", L],
      ["users.list", {}, "/users", L],
      ["split_transfers.list", {}, "/split_transfers", L],
      ["transfer_attempts.list", {}, "/transfer_attempts", L],
    ],
  ],
])("Finix read actions: %s", (_, cases) => {
  it.each(cases)("FINIX-3.1 FINIX-6.1 %s builds the right request", (id, input, path, query) => {
    expect(build(id, input)).toEqual({ method: "GET", path, query });
  });
});

describe("Finix catalog rules", () => {
  it("FINIX-4.4 links ID fields in every result to their Get actions", () => {
    for (const a of finixActions) {
      const links = new Map(a.result?.links?.map((l) => [l.field, l]));
      expect(links.get("merchant"), a.id).toEqual({ field: "merchant", actionId: "merchants.get", param: "merchant_id" });
      expect(links.get("source")?.actionId, a.id).toBe("payment_instruments.get");
      expect(links.get("parent_transfer_id")?.actionId, a.id).toBe("transfers.get");
      expect(links.get("dispute")?.actionId, a.id).toBe("disputes.get");
    }
  });

  it("has unique ids, with 31 Phase A read actions", () => {
    expect(new Set(finixActions.map((a) => a.id)).size).toBe(finixActions.length);
    expect(finixActions.filter((a) => a.kind === "read")).toHaveLength(31);
  });

  it("FINIX-3.1 FINIX-3.2 read actions are GETs and every GET is a read", () => {
    for (const a of finixActions) {
      expect(a.kind === "read", a.id).toBe(a.method === "GET");
    }
  });

  it("FINIX-3.4 actions that move money, reverse, void or cancel are destructive", () => {
    const destructive = finixActions.filter((a) => a.kind === "destructive").map((a) => a.id);
    expect(destructive.sort()).toEqual([
      "authorizations.capture",
      "authorizations.void",
      "disputes.accept",
      "subscriptions.cancel",
      "transfers.create",
      "transfers.refund",
    ]);
  });

  it("FINIX-3.3 FINIX-4.1 every list action reads _embedded.<key>, takes limit 1–100 and has table columns", () => {
    for (const a of finixActions.filter((x) => x.result?.listPath)) {
      expect(a.result?.listPath, a.id).toMatch(/^_embedded\.[a-z_]+$/);
      expect(a.result?.columns?.length, a.id).toBeGreaterThan(1);
      const limit = a.params.query?.shape.limit;
      expect(limit, a.id).toBeDefined();
      expect(a.params.query?.parse({}).limit, a.id).toBe(20);
    }
  });
});

describe("Finix write actions: transfers (task F3.1)", () => {
  const sale = { merchant: "MU1", source: "PI1", amount: 1050 };

  it("FINIX-3.2 transfers.create sends the sale body with USD by default", () => {
    expect(build("transfers.create", { body: { ...sale, idempotency_id: "idem-1", tags: { order: "42" } } })).toEqual({
      method: "POST",
      path: "/transfers",
      query: {},
      body: { ...sale, currency: "USD", idempotency_id: "idem-1", tags: { order: "42" } },
    });
  });

  it("FINIX-3.2 the form prefills a generated idempotency_id, and the user may clear it", () => {
    const schema = z.toJSONSchema(action("transfers.create").params.body!, { io: "input" }) as {
      properties: Record<string, Record<string, unknown>>;
      required: string[];
    };
    expect(schema.properties.idempotency_id).toMatchObject({ type: "string", "x-generate": "uuid" });
    expect(schema.required).toEqual(["merchant", "source", "amount"]);
  });

  it("FINIX-3.5 rejects a non-integer or zero amount, and a long statement descriptor", () => {
    expect(bodyErrors("transfers.create", { ...sale, amount: 10.5 })).toEqual([expect.stringMatching(/^amount:/)]);
    expect(bodyErrors("transfers.create", { ...sale, amount: 0 })).toEqual([expect.stringMatching(/^amount:/)]);
    expect(bodyErrors("transfers.create", { ...sale, statement_descriptor: "x".repeat(21) })).toEqual([
      expect.stringMatching(/^statement_descriptor:/),
    ]);
  });

  it("FINIX-3.2 transfers.refund posts refund_amount to the reversals path", () => {
    expect(build("transfers.refund", { path: { transfer_id: "TR1" }, body: { refund_amount: 500 } })).toEqual({
      method: "POST",
      path: "/transfers/TR1/reversals",
      query: {},
      body: { refund_amount: 500 },
    });
  });

  it("FINIX-3.2 transfers.update_tags puts the tags", () => {
    expect(build("transfers.update_tags", { path: { transfer_id: "TR1" }, body: { tags: { a: "b" } } })).toEqual({
      method: "PUT",
      path: "/transfers/TR1",
      query: {},
      body: { tags: { a: "b" } },
    });
  });
});

describe("Finix write actions: authorizations (task F3.2)", () => {
  it("FINIX-3.2 authorizations.create posts the same body as a sale", () => {
    expect(build("authorizations.create", { body: { merchant: "MU1", source: "PI1", amount: 100, currency: "CAD" } })).toEqual({
      method: "POST",
      path: "/authorizations",
      query: {},
      body: { merchant: "MU1", source: "PI1", amount: 100, currency: "CAD" },
    });
  });

  it("FINIX-3.2 capture and void share one path but send different bodies", () => {
    const path = { authorization_id: "AU1" };
    const capture = build("authorizations.capture", { path, body: { capture_amount: 150, fee: 10 } });
    const voided = build("authorizations.void", { path, body: { capture_amount: 150 } });
    expect(capture).toEqual({ method: "PUT", path: "/authorizations/AU1", query: {}, body: { capture_amount: 150, fee: 10 } });
    expect(voided).toEqual({ method: "PUT", path: "/authorizations/AU1", query: {}, body: { void_me: true } });
  });

  it("FINIX-3.2 capture leaves fee out when empty and rejects a fee not below the amount", () => {
    expect(build("authorizations.capture", { path: { authorization_id: "AU1" }, body: { capture_amount: 150 } }).body).toEqual({
      capture_amount: 150,
    });
    expect(bodyErrors("authorizations.capture", { capture_amount: 150, fee: 150 })).toEqual([
      "fee: Fee must be less than the capture amount",
    ]);
  });
});

describe("Finix write actions: identities and merchants (task F3.3)", () => {
  const address = { line1: "741 Douglass St", city: "San Mateo", region: "CA", postal_code: "94114", country: "USA" };

  it("FINIX-3.2 identities.create posts the entity and tags", () => {
    const body = { entity: { first_name: "John", email: "john@example.com", personal_address: address }, tags: { k: "v" } };
    expect(build("identities.create", { body })).toEqual({ method: "POST", path: "/identities", query: {}, body });
  });

  it("FINIX-3.2 identities.create accepts an empty entity, as Finix does for buyers", () => {
    expect(build("identities.create", { body: { entity: {} } }).body).toEqual({ entity: {} });
  });

  it("checks Finix's field limits before sending", () => {
    expect(
      bodyErrors("identities.create", {
        entity: {
          first_name: "x".repeat(21),
          email: "not-an-email",
          phone: "415-888",
          personal_address: { ...address, region: "California", country: "US" },
        },
      }),
    ).toEqual([
      expect.stringMatching(/^entity.first_name:/),
      expect.stringMatching(/^entity.email:/),
      "entity.phone: Digits only, e.g. 14158885080",
      "entity.personal_address.region: Use the 2-letter code, e.g. CA",
      "entity.personal_address.country: Use the 3-letter ISO code, e.g. USA",
    ]);
    expect(bodyErrors("identities.create", { entity: { personal_address: { line1: "x" } } })).toHaveLength(4);
  });

  it("FINIX-3.2 identities.update puts changed details and needs at least one change", () => {
    expect(build("identities.update", { path: { identity_id: "ID1" }, body: { tags: { a: "b" } } })).toEqual({
      method: "PUT",
      path: "/identities/ID1",
      query: {},
      body: { tags: { a: "b" } },
    });
    expect(bodyErrors("identities.update", {})).toEqual([": Change the details or the tags"]);
  });

  it("FINIX-3.2 merchants.verify posts an empty body", () => {
    expect(build("merchants.verify", { path: { merchant_id: "MU1" } })).toEqual({
      method: "POST",
      path: "/merchants/MU1/verifications",
      query: {},
      body: {},
    });
  });
});

describe("Finix write actions: webhooks (task F3.4)", () => {
  it("FINIX-3.2 webhooks.create posts the URL, events and authentication", () => {
    const body = {
      url: "https://example.com/finix",
      enabled_events: [{ entity: "transfer", types: ["created"] }],
      authentication: { type: "BASIC", basic: { username: "u", password: "p" } },
    };
    expect(build("webhooks.create", { body })).toEqual({ method: "POST", path: "/webhooks", query: {}, body });
  });

  it("webhooks.create rejects a non-HTTP URL and incomplete authentication", () => {
    expect(bodyErrors("webhooks.create", { url: "ftp://example.com" })).toEqual([expect.stringMatching(/^url:/)]);
    expect(bodyErrors("webhooks.create", { url: "https://x.io", authentication: { type: "BEARER" } })).toEqual([
      expect.stringMatching(/^authentication.bearer:/),
    ]);
  });

  it("FINIX-3.2 webhooks.set_enabled puts enabled", () => {
    expect(build("webhooks.set_enabled", { path: { webhook_id: "WH1" }, body: { enabled: false } })).toEqual({
      method: "PUT",
      path: "/webhooks/WH1",
      query: {},
      body: { enabled: false },
    });
  });
});

describe("Finix write actions: disputes and subscriptions (task F3.5)", () => {
  it("FINIX-3.2 disputes.accept posts a required note", () => {
    expect(build("disputes.accept", { path: { dispute_id: "DI1" }, body: { note: "Valid claim" } })).toEqual({
      method: "POST",
      path: "/disputes/DI1/accept",
      query: {},
      body: { note: "Valid claim" },
    });
    expect(bodyErrors("disputes.accept", { note: " " })).toEqual(["note: A note is required"]);
  });

  it("FINIX-3.2 subscriptions.cancel is a DELETE with no body", () => {
    expect(build("subscriptions.cancel", { path: { subscription_id: "subscription_1" } })).toEqual({
      method: "DELETE",
      path: "/subscriptions/subscription_1",
      query: {},
    });
  });
});

describe("Finix Phase B catalog", () => {
  it("FINIX-3.2 has all 13 write actions from design §3", () => {
    expect(finixActions.filter((a) => a.kind !== "read").map((a) => a.id)).toEqual([
      "transfers.create",
      "transfers.refund",
      "transfers.update_tags",
      "authorizations.create",
      "authorizations.capture",
      "authorizations.void",
      "identities.create",
      "identities.update",
      "merchants.verify",
      "disputes.accept",
      "webhooks.create",
      "webhooks.set_enabled",
      "subscriptions.cancel",
    ]);
  });

  it("CORE-5.1 every write body converts to JSON Schema for the form", () => {
    for (const a of finixActions.filter((x) => x.params.body)) {
      expect(() => z.toJSONSchema(a.params.body!, { io: "input" }), a.id).not.toThrow();
    }
  });
});
