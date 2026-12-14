import { describe, expect, it } from "vitest";
import { getAtPath } from "./result";

describe("getAtPath", () => {
  it("CORE-6.3 reads a dot path", () => {
    expect(getAtPath({ _embedded: { transfers: [1, 2] } }, "_embedded.transfers")).toEqual([1, 2]);
    expect(getAtPath({ a: { b: 0 } }, "a.b")).toBe(0);
  });

  it("returns undefined for missing or non-object steps", () => {
    expect(getAtPath({ a: 1 }, "a.b")).toBeUndefined();
    expect(getAtPath(null, "a")).toBeUndefined();
    expect(getAtPath({}, "x.y")).toBeUndefined();
  });
});
