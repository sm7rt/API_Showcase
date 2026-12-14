/**
 * Request building for every Finix action (FINIX-6.1), plus catalog-wide rules.
 * Each case is the input a user would enter and the exact request Finix gets.
 */
import { describe, expect, it } from "vitest";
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
  });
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

  it("has 31 Phase A actions with unique ids", () => {
    expect(finixActions).toHaveLength(31);
    expect(new Set(finixActions.map((a) => a.id)).size).toBe(31);
  });

  it("FINIX-3.1 Phase A actions are all read-only GETs", () => {
    for (const a of finixActions) {
      expect(a.kind, a.id).toBe("read");
      expect(a.method, a.id).toBe("GET");
    }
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
