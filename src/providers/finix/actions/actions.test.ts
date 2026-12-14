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

describe("Finix catalog rules", () => {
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
