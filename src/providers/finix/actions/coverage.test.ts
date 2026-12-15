/**
 * FINIX-7.1: every operation in the Finix API reference has an action.
 * operations.json is the snapshot of the reference (see its "read" date).
 */
import { describe, expect, it } from "vitest";
import operations from "../../../../specs/providers/finix/operations.json";
import { finixActions } from ".";

/** The reference names some path parameters oddly ({authorization_id_void_to}); compare shapes only. */
const key = (method: string, path: string) => `${method} ${path.replace(/\{[^}]+\}/g, "{}")}`;

/** Operations without an action yet. This list may only shrink; it is empty when Phase C is done. */
const KNOWN_GAPS: string[] = [
];

describe("Finix API coverage", () => {
  const covered = new Set(finixActions.map((a) => key(a.method, a.path)));
  const missing = operations.operations.map((o) => key(o.method, o.path)).filter((k) => !covered.has(k));

  it("FINIX-7.1 has an action for every operation in the API reference, apart from the known gaps", () => {
    expect(missing.filter((g) => !KNOWN_GAPS.includes(g))).toEqual([]);
  });

  it("FINIX-7.1 lists no gap that now has an action (the list only shrinks)", () => {
    expect(KNOWN_GAPS.filter((g) => !missing.includes(g))).toEqual([]);
  });

  it("FINIX-7.1 has no action for an endpoint the reference doesn't list", () => {
    const known = new Set(operations.operations.map((o) => key(o.method, o.path)));
    expect(finixActions.filter((a) => !known.has(key(a.method, a.path))).map((a) => a.id)).toEqual([]);
  });
});
