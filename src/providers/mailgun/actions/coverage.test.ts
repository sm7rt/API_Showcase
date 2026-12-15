/**
 * MG-3.1: every Mailgun operation in a delivered phase has an action.
 * operations.json is the snapshot of Mailgun's OpenAPI file (see its "read" date).
 */
import { describe, expect, it } from "vitest";
import snapshot from "../../../../specs/providers/mailgun/operations.json";
import { mailgunActions } from ".";

/** Add "B" when Phase B lands. */
const DELIVERED = ["A"];

/** Mailgun names the same path parameter differently across operations; compare shapes only. */
const key = (method: string, path: string) => `${method} ${path.replace(/\{[^}]+\}/g, "{}")}`;

describe("Mailgun API coverage", () => {
  const delivered = new Map(
    snapshot.operations.filter((o) => DELIVERED.includes(o.phase)).map((o) => [key(o.method, o.path), o]),
  );

  it("MG-3.1 has an action for every operation in a delivered phase", () => {
    const covered = new Set(mailgunActions.map((a) => key(a.method, a.path)));
    expect([...delivered.keys()].filter((k) => !covered.has(k))).toEqual([]);
    expect(delivered.size).toBe(88);
  });

  it("MG-3.1 MG-3.2 has no action outside the delivered phases, and kinds match the snapshot", () => {
    const wrong = mailgunActions.filter((a) => delivered.get(key(a.method, a.path))?.kind !== a.kind);
    expect(wrong.map((a) => a.id)).toEqual([]);
  });
});
