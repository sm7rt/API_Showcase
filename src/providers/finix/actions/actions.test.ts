/**
 * Request building for every Finix action (FINIX-6.1), plus catalog-wide rules.
 * Each case is the input a user would enter and the exact request Finix gets.
 */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { buildRequest } from "@/core/build-request";
import type { ActionDef, ActionInput } from "@/core/provider";
import { finixActions } from ".";

/** FINIX-3.4, FINIX-7.8: every destructive action, sorted. */
const DESTRUCTIVE = [
  "authorizations.capture",
  "authorizations.void",
  "balance_adjustments.create",
  "disputes.accept",
  "disputes.evidence.delete",
  "fees.create",
  "merchants.terminate",
  "settlement_queue_entries.release",
  "settlements.close",
  "settlements.entries.delete",
  "settlements.funding_attempts.create",
  "settlements.transfers.delete",
  "subscriptions.cancel",
  "subscriptions.create",
  "transfers.card_present",
  "transfers.create",
  "transfers.payout",
  "transfers.pull",
  "transfers.refund",
];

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

  it("has unique ids", () => {
    expect(new Set(finixActions.map((a) => a.id)).size).toBe(finixActions.length);
  });

  it("FINIX-3.1 FINIX-3.2 read actions are GETs and every GET is a read", () => {
    for (const a of finixActions) {
      expect(a.kind === "read", a.id).toBe(a.method === "GET");
    }
  });

  it("FINIX-3.4 actions that move money, reverse, void or cancel are destructive", () => {
    const destructive = finixActions.filter((a) => a.kind === "destructive").map((a) => a.id);
    expect(destructive.sort()).toEqual(DESTRUCTIVE);
  });

  it("FINIX-3.3 FINIX-4.1 every list action reads _embedded.<key>, takes limit 1–100 and has table columns", () => {
    for (const a of finixActions.filter((x) => x.result?.listPath)) {
      expect(a.result?.listPath, a.id).toMatch(/^_embedded\.[a-z_]+$/);
      expect(a.result?.columns?.length, a.id).toBeGreaterThan(1);
      const limit = a.params.query?.shape.limit;
      expect(limit, a.id).toBeDefined();
      expect(limit?.parse(undefined), a.id).toBe(20);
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
  it("FINIX-3.2 has all 13 Phase B write actions from design §3", () => {
    expect(finixActions.filter((a) => a.kind !== "read").map((a) => a.id)).toEqual(expect.arrayContaining([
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
    ]));
  });

  it("CORE-5.1 every write body converts to JSON Schema for the form", () => {
    for (const a of finixActions.filter((x) => x.params.body)) {
      expect(() => z.toJSONSchema(a.params.body!, { io: "input" }), a.id).not.toThrow();
    }
  });
});

describe("Finix Phase C: payments (task F4.2)", () => {
  const sale = { merchant: "MU1", source: "PI1", amount: 1050 };

  it("FINIX-7.3 a sale takes advanced fields, with JSON editors for nested data", () => {
    const body = {
      ...sale,
      "3d_secure_session": "3ds_1",
      security_code: "123",
      fee_profile: "FP1",
      supplemental_fee: 50,
      split_transfers: [{ merchant: "MU2", amount: 50 }],
      additional_purchase_data: { customer_reference_number: "c1" },
    };
    expect(build("transfers.create", { body }).body).toEqual({ ...body, currency: "USD" });
    const schema = z.toJSONSchema(action("transfers.create").params.body!, { io: "input" }) as { properties: Record<string, object> };
    expect(schema.properties.split_transfers).toMatchObject({ "x-widget": "json", type: "array" });
    expect(schema.properties.additional_purchase_data).toMatchObject({ "x-widget": "json", type: "object" });
  });

  it("FINIX-7.5 marks the security code sensitive on sales and authorizations", () => {
    expect(action("transfers.create").sensitive).toEqual(["security_code"]);
    expect(action("authorizations.create").sensitive).toEqual(["security_code"]);
    expect(bodyErrors("transfers.create", { ...sale, security_code: "12a" })).toEqual(["security_code: 3 or 4 digits"]);
  });

  it("FINIX-7.2 authorizations take healthcare and receipt data but no sale-only fields", () => {
    const shape = (action("authorizations.create").params.body as z.ZodObject).shape;
    expect(shape).toHaveProperty("additional_healthcare_data");
    expect(shape).not.toHaveProperty("fee_profile");
    expect(shape).not.toHaveProperty("split_transfers");
  });

  it("FINIX-7.2 payouts and pulls post to /transfers with their operation key", () => {
    expect(
      build("transfers.payout", { body: { destination: "PI2", amount: 500, operation_key: "PUSH_TO_ACH", processor: "DUMMY_V1" } }),
    ).toEqual({
      method: "POST",
      path: "/transfers",
      query: {},
      body: { destination: "PI2", amount: 500, currency: "USD", operation_key: "PUSH_TO_ACH", processor: "DUMMY_V1" },
    });
    expect(bodyErrors("transfers.payout", { destination: "PI2", amount: 500, operation_key: "PUSH_TO_ACH" })).toEqual([
      "processor: Bank payouts need a processor",
    ]);
    expect(bodyErrors("transfers.payout", { destination: "PI2", amount: 500, operation_key: "PUSH_TO_CARD" })).toEqual([]);
    expect(bodyErrors("transfers.pull", { source: "PI1", amount: 5, operation_key: "PULL_FROM_SAME_DAY_ACH" })).toEqual([
      "processor: Same-day bank pulls need a processor",
    ]);
    expect(build("transfers.card_present", { body: { device: "DV1", amount: 5, operation_key: "CARD_PRESENT_SALE" } }).body).toEqual({
      device: "DV1",
      amount: 5,
      currency: "USD",
      operation_key: "CARD_PRESENT_SALE",
    });
  });

  it("FINIX-7.3 refunds and captures can split", () => {
    const split = [{ merchant: "MU2", amount: 100 }];
    expect(build("transfers.refund", { path: { transfer_id: "TR1" }, body: { refund_amount: 100, split_transfers: split } }).body).toEqual({
      refund_amount: 100,
      split_transfers: split,
    });
    expect(
      build("authorizations.capture", { path: { authorization_id: "AU1" }, body: { capture_amount: 100, split_transfers: split } }).body,
    ).toEqual({ capture_amount: 100, split_transfers: split });
  });

  it("FINIX-7.1 3D Secure sessions take a payment instrument or a token, not both", () => {
    const base = { merchant_id: "MU1", amount: 100 };
    expect(build("three_d_secure_sessions.create", { body: { ...base, token_id: "TK1" } })).toEqual({
      method: "POST",
      path: "/3d_secure_sessions",
      query: {},
      body: { ...base, currency: "USD", token_id: "TK1" },
    });
    const both = bodyErrors("three_d_secure_sessions.create", { ...base, token_id: "TK1", payment_instrument_id: "PI1" });
    expect(both).toEqual([": Give either a payment instrument ID or a token ID"]);
    expect(build("three_d_secure_sessions.get", { path: { three_d_secure_session_id: "3ds_1" } }).path).toBe("/3d_secure_sessions/3ds_1");
  });

  it("FINIX-7.1 gets a transfer attempt and a split transfer", () => {
    expect(build("transfer_attempts.get", { path: { transfer_attempt_id: "transfer_attempt_1" } }).path).toBe(
      "/transfer_attempts/transfer_attempt_1",
    );
    expect(build("split_transfers.get", { path: { split_transfer_id: "split_transfer_1" } }).path).toBe("/split_transfers/split_transfer_1");
  });
});


describe("Finix Phase C: payment instruments (task F4.3)", () => {
  const sandbox = { environment: "sandbox", label: "US…1", attributes: {} };
  const live = { ...sandbox, environment: "live" };
  const card = { identity: "ID1", name: "Jo Smith", number: "4895 1424 9999 9998", expiration_month: 12, expiration_year: 2029, security_code: "022" };

  it("FINIX-7.4 raw card numbers are Sandbox only, with a reason on Live", () => {
    for (const id of ["payment_instruments.create_card", "payment_instruments.create_wallet_passthrough"]) {
      expect(action(id).availableTo?.(sandbox)).toEqual({ ok: true });
      expect(action(id).availableTo?.(live)).toEqual({
        ok: false,
        reason:
          "Raw card numbers are only accepted on Sandbox. On Live, tokenize the card with Finix.js and use Create a payment instrument from a token.",
      });
    }
    expect(action("payment_instruments.create_from_token").availableTo).toBeUndefined();
  });

  it("FINIX-7.4 creates a card with fixed type, stripping spaces from the number", () => {
    expect(build("payment_instruments.create_card", { body: card })).toEqual({
      method: "POST",
      path: "/payment_instruments",
      query: {},
      body: { ...card, number: "4895142499999998", type: "PAYMENT_CARD" },
    });
    expect(bodyErrors("payment_instruments.create_card", { ...card, number: "4111" })).toEqual(["number: 12 to 19 digits"]);
  });

  it("FINIX-7.5 marks card numbers, codes, cryptograms and account numbers sensitive", () => {
    expect(action("payment_instruments.create_card").sensitive).toEqual(["number", "security_code"]);
    expect(action("payment_instruments.create_wallet_passthrough").sensitive).toEqual(["number", "cryptogram"]);
    expect(action("payment_instruments.create_bank_account").sensitive).toEqual(["account_number"]);
    expect(action("payment_instruments.create_bank_account_ca").sensitive).toEqual(["account_number"]);
    expect(action("payment_instruments.verify").sensitive).toEqual(["security_code"]);
  });

  it("FINIX-7.1 each create variant sends its fixed fields", () => {
    expect(build("payment_instruments.create_from_token", { body: { identity: "ID1", token: "TK1" } }).body).toEqual({
      identity: "ID1",
      token: "TK1",
      type: "TOKEN",
    });
    const us = { identity: "ID1", account_number: "123123123", bank_code: "123123123", account_type: "PERSONAL_CHECKING" };
    expect(build("payment_instruments.create_bank_account", { body: us }).body).toEqual({ ...us, type: "BANK_ACCOUNT" });
    expect(bodyErrors("payment_instruments.create_bank_account", { ...us, bank_code: "12" })).toEqual(["bank_code: 9 digits"]);
    const ca = { identity: "ID1", account_number: "1234567", institution_number: "001", transit_number: "12345", account_type: "BUSINESS_CHECKING" };
    expect(build("payment_instruments.create_bank_account_ca", { body: ca }).body).toEqual({
      ...ca,
      type: "BANK_ACCOUNT",
      country: "CAN",
      currency: "CAD",
    });
    expect(build("payment_instruments.create_from_plaid", { body: { identity: "ID1", third_party_token: "p1" } }).body).toEqual({
      identity: "ID1",
      third_party_token: "p1",
      type: "BANK_ACCOUNT",
      third_party: "PLAID",
    });
    const wallet = { type: "GOOGLE_PAY", identity: "ID1", merchant_identity: "ID2", third_party_token: "{}" };
    expect(build("payment_instruments.create_wallet", { body: wallet }).body).toEqual(wallet);
  });

  it("FINIX-7.1 updates and verifies an instrument with PUT", () => {
    const path = { payment_instrument_id: "PI1" };
    expect(build("payment_instruments.update", { path, body: { enabled: false } })).toEqual({
      method: "PUT",
      path: "/payment_instruments/PI1",
      query: {},
      body: { enabled: false },
    });
    expect(bodyErrors("payment_instruments.update", {})).toEqual([": Change at least one field"]);
    expect(build("payment_instruments.verify", { path, body: { merchant: "MU1", security_code: "123" } }).body).toEqual({
      merchant: "MU1",
      security_code: "123",
      verify_payment_card: true,
    });
    expect(bodyErrors("payment_instruments.verify", { merchant: "MU1" })).toEqual([
      ": Give a security code, an address or name details to check",
    ]);
    expect(build("payment_instruments.verify_microdeposits", { path, body: { verification_code: "AB12" } }).body).toEqual({
      verification_code: "AB12",
      verify_microdeposits: true,
    });
    expect(build("payment_instruments.verify_push_to_card", { path, body: { processor: "DUMMY_V1" } })).toEqual({
      method: "POST",
      path: "/payment_instruments/PI1/verifications",
      query: {},
      body: { processor: "DUMMY_V1" },
    });
    expect(build("payment_instruments.history.list", { path }).path).toBe("/payment_instruments/PI1/instrument_history");
  });

  it("FINIX-7.1 Apple Pay sessions, associations and microdeposits", () => {
    expect(build("apple_pay_sessions.create", { body: { domain: "shop.example.com" } })).toEqual({
      method: "POST",
      path: "/apple_pay_sessions",
      query: {},
      body: { domain: "shop.example.com" },
    });
    const assoc = { merchant_id: "MU1", payment_instrument_id: "PI1" };
    expect(build("payment_instrument_associations.create", { body: assoc }).body).toEqual(assoc);
    expect(
      build("payment_instrument_associations.update", { path: { payment_instrument_association_id: "pia_1" }, body: { enabled: false } }),
    ).toMatchObject({ method: "PUT", path: "/payment_instrument_associations/pia_1", body: { enabled: false } });
    expect(build("payment_instrument_associations.list", { query: { merchant_id: "MU1" } }).query).toMatchObject({ merchant_id: "MU1" });
    expect(build("microdeposits.get", { path: { microdeposit_id: "md_1" } }).path).toBe("/microdeposits/md_1");
  });
});

describe("Finix Phase C: identities and merchants (task F4.4)", () => {
  it("FINIX-7.1 creates a seller identity from JSON entity and underwriting data", () => {
    const body = {
      type: "BUSINESS",
      identity_roles: ["SELLER"],
      entity: { business_name: "Petes Pizza" },
      additional_underwriting_data: { annual_ach_volume: 200000 },
    };
    expect(build("identities.create_full", { body })).toEqual({ method: "POST", path: "/identities", query: {}, body });
    expect(bodyErrors("identities.create_full", { type: "BUSINESS" })).toEqual(["entity: Invalid input: expected record, received undefined"]);
    const schema = z.toJSONSchema(action("identities.create_full").params.body!, { io: "input" }) as { properties: Record<string, object> };
    expect(schema.properties.entity).toMatchObject({ "x-widget": "json" });
  });

  it("FINIX-7.1 associated identities and identity verification", () => {
    const path = { identity_id: "ID1" };
    expect(build("identities.associated.list", { path }).path).toBe("/identities/ID1/associated_identities");
    expect(build("identities.associated.create", { path, body: { entity: { first_name: "Jo" } } })).toMatchObject({
      method: "POST",
      path: "/identities/ID1/associated_identities",
      body: { entity: { first_name: "Jo" } },
    });
    expect(build("identities.verify", { path })).toEqual({ method: "POST", path: "/identities/ID1/verifications", query: {}, body: {} });
  });

  it("FINIX-7.1 creates and updates a merchant", () => {
    expect(build("merchants.create", { path: { identity_id: "ID1" }, body: { processor: "DUMMY_V1", refunds_disabled: true } })).toEqual({
      method: "POST",
      path: "/identities/ID1/merchants",
      query: {},
      body: { processor: "DUMMY_V1", refunds_disabled: true },
    });
    const path = { merchant_id: "MU1" };
    expect(build("merchants.update", { path, body: { settlement_queue_mode: "MANUAL" } })).toEqual({
      method: "PUT",
      path: "/merchants/MU1",
      query: {},
      body: { settlement_queue_mode: "MANUAL" },
    });
    expect(bodyErrors("merchants.update", {})).toEqual([": Change at least one field"]);
    expect(action("merchants.update").params.body).not.toHaveProperty("shape.is_terminated");
  });

  it("FINIX-7.8 terminating a merchant is destructive and always sends is_terminated", () => {
    expect(action("merchants.terminate").kind).toBe("destructive");
    expect(build("merchants.terminate", { path: { merchant_id: "MU1" }, body: { is_terminated: false } }).body).toEqual({ is_terminated: true });
  });

  it("FINIX-7.1 onboarding forms and their links", () => {
    const body = {
      merchant_processors: [{ processor: "DUMMY_V1" }],
      onboarding_data: { entity: {} },
      onboarding_link_details: { return_url: "https://example.com" },
    };
    expect(build("onboarding_forms.create", { body })).toEqual({ method: "POST", path: "/onboarding_forms", query: {}, body });
    const link = {
      return_url: "https://example.com/done",
      expired_session_url: "https://example.com/expired",
      fee_details_url: "https://example.com/fees",
      terms_of_service_url: "https://example.com/terms",
    };
    expect(build("onboarding_forms.links.create", { path: { onboarding_form_id: "obf_1" }, body: link })).toEqual({
      method: "POST",
      path: "/onboarding_forms/obf_1/links",
      query: {},
      body: link,
    });
    expect(build("onboarding_forms.get", { path: { onboarding_form_id: "obf_1" } }).path).toBe("/onboarding_forms/obf_1");
  });

  it("FINIX-7.1 lists, gets and completes compliance forms", () => {
    expect(build("compliance_forms.list", { query: { state: "INCOMPLETE" } }).query).toMatchObject({ state: "INCOMPLETE" });
    expect(build("compliance_forms.get", { path: { compliance_form_id: "cf_1" } }).path).toBe("/compliance_forms/cf_1");
    const body = { pci_saq_a: { name: "Jo Smith", title: "CEO" } };
    expect(build("compliance_forms.complete", { path: { compliance_form_id: "cf_1" }, body })).toEqual({
      method: "PUT",
      path: "/compliance_forms/cf_1",
      query: {},
      body,
    });
  });
});

describe("Finix Phase C: settlements, balances and fees (task F4.5)", () => {
  const path = { settlement_id: "ST1" };

  it("FINIX-7.1 closes a settlement with STOP_ACCRUAL", () => {
    expect(build("settlements.close", { path })).toEqual({
      method: "PUT",
      path: "/settlements/ST1",
      query: {},
      body: { action: "STOP_ACCRUAL" },
    });
  });

  it("FINIX-7.1 removes settlement entries and transfers with a DELETE body", () => {
    expect(build("settlements.entries.delete", { path, body: { settlement_entry_ids: ["se_1", "se_2"] } })).toEqual({
      method: "DELETE",
      path: "/settlements/ST1/entries",
      query: {},
      body: { settlement_entry_ids: ["se_1", "se_2"] },
    });
    expect(bodyErrors("settlements.transfers.delete", { transfers: [] })).toEqual(["transfers: Too small: expected array to have >=1 items"]);
    expect(build("settlements.transfers.delete", { path, body: { transfers: ["TR1"] } }).body).toEqual({ transfers: ["TR1"] });
  });

  it("FINIX-7.1 lists settlement entries, fees, transfers and funding attempts", () => {
    expect(build("settlements.entries.list", { path }).path).toBe("/settlements/ST1/entries");
    expect(action("settlements.fees.list").result?.pagination).toBeUndefined();
    expect(action("settlements.transfers.list").result?.pagination).toBe("cursor");
    expect(build("settlements.funding_attempts.create", { path, body: { amount: 100 } })).toEqual({
      method: "POST",
      path: "/settlements/ST1/funding_transfer_attempts",
      query: {},
      body: { amount: 100 },
    });
  });

  it("FINIX-7.1 releases settlement queue entries", () => {
    expect(build("settlement_queue_entries.release", { body: { ids: ["q1"] } })).toEqual({
      method: "PUT",
      path: "/settlement_queue_entries",
      query: {},
      body: { ids: ["q1"], action: "RELEASE" },
    });
    expect(build("settlement_queue_entries.get", { path: { settlement_queue_entry_id: "q1" } }).path).toBe("/settlement_queue_entries/q1");
  });

  it("FINIX-7.1 tops up a balance with the only values Finix accepts as defaults", () => {
    const body = build("balance_adjustments.create", { body: { amount: 500, description: "Top up", instrument_id: "PI1" } }).body as Record<string, unknown>;
    expect(body).toMatchObject({ amount: 500, currency: "USD", processor: "DUMMY_V1", rail: "ACH", type: "TOP_UP", instrument_id: "PI1" });
    expect(build("balances.get", { path: { balance_id: "b1" } }).path).toBe("/balances/b1");
    expect(build("balance_entries.get", { path: { balance_entry_id: "be1" } }).path).toBe("/balance_entries/be1");
  });

  it("FINIX-7.1 custom fees always send CUSTOM type and subtype", () => {
    expect(build("fees.create", { body: { merchant: "MU1", amount: 100, fee_type: "OTHER" } })).toEqual({
      method: "POST",
      path: "/fees",
      query: {},
      body: { merchant: "MU1", amount: 100, currency: "USD", fee_type: "CUSTOM", fee_subtype: "CUSTOM" },
    });
    expect(build("fees.update_tags", { path: { fee_id: "FE1" }, body: { tags: { a: "b" } } })).toMatchObject({
      method: "PUT",
      path: "/fees/FE1",
      body: { tags: { a: "b" } },
    });
  });

  it("FINIX-7.3 a fee profile merges More fees into the body; named fields win", () => {
    const body = { fixed_fee: 30, basis_points: 290, more_fees: { visa_basis_points: 10, fixed_fee: 99 } };
    expect(build("fee_profiles.create", { body }).body).toEqual({ fixed_fee: 30, basis_points: 290, visa_basis_points: 10 });
  });

  it("FINIX-7.1 disbursement rules and usages need linked_to", () => {
    expect(action("disbursement_rules.list").params.query!.safeParse({}).success).toBe(false);
    expect(build("disbursement_rules.usages.list", { query: { linked_to: "AP1" } })).toMatchObject({
      path: "/disbursement_rules/current_usages",
      query: { linked_to: "AP1", limit: "20" },
    });
  });
});

describe("Finix Phase C: disputes and files (task F4.6)", () => {
  const pdf = { name: "receipt.pdf", type: "application/pdf", size: 3, data: "JVBE" };
  const evidence = { dispute_id: "DI1", evidence_id: "DF1" };

  it("FINIX-7.1 submits a dispute and updates its tags", () => {
    expect(build("disputes.submit", { path: { dispute_id: "DI1" }, body: { note: "Delivered", amount: 500 } })).toEqual({
      method: "POST",
      path: "/disputes/DI1/submit",
      query: {},
      body: { note: "Delivered", amount: 500 },
    });
    expect(bodyErrors("disputes.submit", {})).toEqual(["note: Invalid input: expected string, received undefined"]);
    expect(build("disputes.update_tags", { path: { dispute_id: "DI1" }, body: { tags: { case: "7" } } })).toMatchObject({
      method: "PUT",
      path: "/disputes/DI1",
    });
    expect(build("disputes.adjustment_transfers.list", { path: { dispute_id: "DI1" } }).path).toBe("/disputes/DI1/adjustment_transfers");
  });

  it("FINIX-7.6 uploads evidence and files as multipart", () => {
    expect(build("disputes.evidence.upload", { path: { dispute_id: "DI1" }, body: { file: pdf } })).toEqual({
      method: "POST",
      path: "/disputes/DI1/evidence",
      query: {},
      body: { file: pdf },
      encoding: "multipart",
    });
    expect(build("files.upload", { path: { file_id: "file_1" }, body: { file: pdf } })).toMatchObject({
      path: "/files/file_1/upload",
      encoding: "multipart",
    });
    expect(bodyErrors("files.upload", { file: { ...pdf, size: 0 } })).toEqual(["file.size: The file is empty"]);
  });

  it("FINIX-7.6 downloads evidence and files", () => {
    expect(action("disputes.evidence.download").download).toBe(true);
    expect(build("disputes.evidence.download", { path: evidence }).path).toBe("/disputes/DI1/evidence/DF1/download");
    expect(action("files.download").download).toBe(true);
    expect(build("files.download", { path: { file_id: "file_1" }, query: { stream: true } })).toMatchObject({
      path: "/files/file_1/download",
      query: { stream: "true" },
    });
  });

  it("FINIX-7.8 deleting evidence is destructive", () => {
    expect(build("disputes.evidence.delete", { path: evidence })).toEqual({ method: "DELETE", path: "/disputes/DI1/evidence/DF1", query: {} });
    expect(action("disputes.evidence.delete").kind).toBe("destructive");
    expect(build("disputes.evidence.get", { path: evidence }).path).toBe("/disputes/DI1/evidence/DF1");
    expect(build("disputes.evidence.update_tags", { path: evidence, body: { tags: {} } }).method).toBe("PUT");
  });

  it("FINIX-7.1 creates files and external links", () => {
    const body = { type: "PASSPORT", linked_to: "MU1", display_name: "Passport" };
    expect(build("files.create", { body })).toEqual({ method: "POST", path: "/files", query: {}, body });
    expect(bodyErrors("files.create", { ...body, type: "SELFIE" })[0]).toMatch(/^type: /);
    expect(build("files.external_links.create", { path: { file_id: "file_1" }, body: { type: "VIEW", duration: 30 } })).toEqual({
      method: "POST",
      path: "/files/file_1/external_links",
      query: {},
      body: { type: "VIEW", duration: 30 },
    });
    expect(build("files.external_links.get", { path: { file_id: "file_1", external_link_id: "link_1" } }).path).toBe(
      "/files/file_1/external_links/link_1",
    );
  });
});

describe("Finix Phase C: devices, receipts, subscriptions and more (task F4.7)", () => {
  it("FINIX-7.1 devices: get with connection, update, metrics, create", () => {
    const path = { device_id: "DV1" };
    expect(build("devices.get", { path, query: { include_connection: true } })).toMatchObject({
      path: "/devices/DV1",
      query: { include_connection: "true" },
    });
    expect(build("devices.update", { path, body: { action: "DEACTIVATE" } })).toMatchObject({ method: "PUT", body: { action: "DEACTIVATE" } });
    expect(bodyErrors("devices.update", {})).toEqual([": Change at least one field"]);
    expect(build("devices.metrics.list", { path }).path).toBe("/devices/DV1/device_metrics");
    const device = { name: "Front desk", model: "PAX_A920PRO", serial_number: "1850" };
    expect(build("merchants.devices.create", { path: { merchant_id: "MU1" }, body: device })).toEqual({
      method: "POST",
      path: "/merchants/MU1/devices",
      query: {},
      body: device,
    });
  });

  it("FINIX-7.1 gateway integrations need linked_to to list", () => {
    expect(action("gateway_integrations.list").params.query!.safeParse({}).success).toBe(false);
    expect(build("gateway_integrations.create", { body: { email: "ops@example.com" } }).body).toEqual({
      type: "CYBERSOURCE",
      email: "ops@example.com",
    });
    expect(build("gateway_integrations.get", { path: { gateway_integration_id: "g1" } }).path).toBe("/gateway_integrations/g1");
  });

  it("FINIX-7.1 receipts and delivery attempts", () => {
    const methods = [{ type: "EMAIL", destinations: ["jo@example.com"] }];
    expect(build("receipts.create", { body: { entity_id: "TR1", send_receipt_to_buyer: true, requested_delivery_methods: methods } })).toEqual({
      method: "POST",
      path: "/receipts",
      query: {},
      body: { entity_id: "TR1", send_receipt_to_buyer: true, requested_delivery_methods: methods },
    });
    expect(build("receipts.delivery_attempts.create", { path: { receipt_id: "r1" }, body: { requested_delivery_methods: methods } })).toMatchObject({
      path: "/receipts/r1/delivery_attempts",
      body: { requested_delivery_methods: methods },
    });
    expect(build("receipts.get", { path: { receipt_id: "r1" } }).path).toBe("/receipts/r1");
  });

  it("FINIX-7.8 creating a subscription is destructive and needs a plan or its own terms", () => {
    expect(action("subscriptions.create").kind).toBe("destructive");
    const base = { linked_to: "MU1", buyer_details: { identity_id: "ID1" } };
    expect(build("subscriptions.create", { body: { ...base, subscription_plan_id: "plan_1" } }).body).toEqual({
      ...base,
      subscription_plan_id: "plan_1",
      linked_type: "MERCHANT",
    });
    expect(bodyErrors("subscriptions.create", { ...base, amount: 100 })).toEqual([
      ": Give a plan ID, or the amount, currency, billing interval and subscription details",
    ]);
    const own = { ...base, amount: 100, currency: "USD", billing_interval: "MONTHLY", subscription_details: { collection_method: "BILL_AUTOMATICALLY" } };
    expect(bodyErrors("subscriptions.create", own)).toEqual([]);
  });

  it("FINIX-7.1 updates subscriptions, credits them and manages plans", () => {
    const path = { subscription_id: "sub_1" };
    expect(build("subscriptions.update", { path, body: { billing_cycle_day: 15 } })).toMatchObject({ method: "PUT", path: "/subscriptions/sub_1" });
    expect(build("subscriptions.balance_entries.create", { path, body: { amount: 200 } }).body).toEqual({
      amount: 200,
      currency: "USD",
      type: "CREDIT",
    });
    expect(
      build("subscriptions.balance_entries.update_tags", { path: { ...path, subscription_balance_entry_id: "sbe_1" }, body: { tags: {} } }).path,
    ).toBe("/subscriptions/sub_1/subscription_balance_entries/sbe_1");
    const plan = { plan_name: "Gold", linked_to: "MU1", amount: 999, billing_interval: "MONTHLY", billing_defaults: { send_invoice: false } };
    expect(build("subscription_plans.create", { body: plan }).body).toEqual({ ...plan, currency: "USD", linked_type: "MERCHANT" });
    expect(build("subscription_plans.update", { path: { subscription_plan_id: "plan_1" }, body: { state: "INACTIVE" } })).toMatchObject({
      method: "PUT",
      path: "/subscription_plans/plan_1",
      body: { state: "INACTIVE" },
    });
  });

  it("FINIX-7.1 users, verifications and webhook updates", () => {
    expect(build("users.update", { path: { user_id: "US1" }, body: { enabled: false } }).body).toEqual({ enabled: false });
    expect(build("verifications.get", { path: { verification_id: "VI1" } }).path).toBe("/verifications/VI1");
    expect(build("users.get", { path: { user_id: "US1" } }).path).toBe("/users/US1");
    const path = { webhook_id: "WH1" };
    expect(build("webhooks.update", { path, body: { generate_new_secret: true, previous_secret_active_hours: 2 } }).body).toEqual({
      generate_new_secret: true,
      previous_secret_active_hours: 2,
    });
    expect(bodyErrors("webhooks.update", { generate_new_secret: true })).toEqual([
      "previous_secret_active_hours: Say how many hours the old secret keeps working",
    ]);
    expect(bodyErrors("webhooks.update", { previous_secret_active_hours: 25 })[0]).toMatch(/^previous_secret_active_hours: /);
  });
});
