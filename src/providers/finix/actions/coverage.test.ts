/**
 * FINIX-7.1: every operation in the Finix API reference has an action.
 * operations.json is the snapshot of the reference (see its "read" date).
 */
import { describe, expect, it } from "vitest";
import operations from "../../../../specs/providers/finix/operations.json";
import { finixActions } from ".";

/** The reference names some path parameters oddly ({authorization_id_void_to}); compare shapes only. */
const key = (method: string, path: string) => `${method} ${path.replace(/\{[^}]+\}/g, "{}")}`;

describe("Finix API coverage", () => {
  const covered = new Set(finixActions.map((a) => key(a.method, a.path)));

  it("FINIX-7.1 has an action for every operation in the API reference", () => {
    const missing = operations.operations.map((o) => key(o.method, o.path)).filter((k) => !covered.has(k));
    expect(missing).toEqual([]);
  });

  it("FINIX-7.1 has no action for an endpoint the reference doesn't list", () => {
    const known = new Set(operations.operations.map((o) => key(o.method, o.path)));
    expect(finixActions.filter((a) => !known.has(key(a.method, a.path))).map((a) => a.id)).toEqual([]);
  });
});
