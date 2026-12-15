import { describe, expect, it } from "vitest";
import { z } from "zod";
import { BuildRequestError, buildRequest, pathPlaceholders } from "./build-request";
import type { ActionDef } from "./provider";

function action(overrides: Partial<ActionDef> = {}): ActionDef {
  return {
    id: "things.get",
    name: "Get a thing",
    description: "",
    category: "Things",
    kind: "read",
    method: "GET",
    path: "/things/{thing_id}",
    params: { path: z.object({ thing_id: z.string() }) },
    ...overrides,
  };
}

describe("buildRequest", () => {
  it("CORE-5.4 fills path placeholders", () => {
    expect(buildRequest(action(), { path: { thing_id: "TH123" } })).toEqual({
      method: "GET",
      path: "/things/TH123",
      query: {},
    });
  });

  it("CORE-5.4 fills several placeholders", () => {
    const a = action({ path: "/a/{x}/b/{y}" });
    expect(buildRequest(a, { path: { x: "1", y: 2 } }).path).toBe("/a/1/b/2");
  });

  it("CORE-5.4 URL-encodes path values so they cannot change the path", () => {
    expect(buildRequest(action(), { path: { thing_id: "../admin?x=1#y" } }).path).toBe(
      "/things/..%2Fadmin%3Fx%3D1%23y",
    );
  });

  it.each([undefined, null, ""])("CORE-5.4 rejects a missing path parameter (%s)", (value) => {
    expect(() => buildRequest(action(), { path: { thing_id: value } })).toThrow(BuildRequestError);
    expect(() => buildRequest(action(), {})).toThrow(/Missing path parameter "thing_id"/);
  });

  it("rejects an object as a path value", () => {
    expect(() => buildRequest(action(), { path: { thing_id: { a: 1 } } })).toThrow(/single value/);
  });

  it("CORE-5.4 serializes the query, skipping empty values", () => {
    const a = action({ path: "/things", params: { query: z.object({}) } });
    const req = buildRequest(a, {
      query: { limit: 20, state: "SUCCEEDED", flag: false, empty: "", none: null, missing: undefined },
    });
    expect(req.query).toEqual({ limit: "20", state: "SUCCEEDED", flag: "false" });
  });

  it("CORE-5.4 repeats array query keys and drops empty items", () => {
    const a = action({ path: "/things" });
    expect(buildRequest(a, { query: { type: ["A", "", "B", null], none: [] } }).query).toEqual({
      type: ["A", "B"],
    });
  });

  it("CORE-5.4 writes dates as ISO 8601", () => {
    const a = action({ path: "/things" });
    const req = buildRequest(a, { query: { "created_at.gte": new Date("2026-12-01T00:00:00Z") } });
    expect(req.query).toEqual({ "created_at.gte": "2026-12-01T00:00:00.000Z" });
  });

  it("rejects an object as a query value", () => {
    const a = action({ path: "/things" });
    expect(() => buildRequest(a, { query: { filter: { a: 1 } } })).toThrow(/single value or a list/);
  });

  it("CORE-5.4 attaches the body when the action declares one", () => {
    const a = action({ method: "POST", path: "/things", params: { body: z.object({ name: z.string() }) } });
    expect(buildRequest(a, { body: { name: "x" } })).toEqual({
      method: "POST",
      path: "/things",
      query: {},
      body: { name: "x" },
    });
  });

  it("ignores a body for actions that declare none", () => {
    const a = action({ path: "/things", params: {} });
    expect(buildRequest(a, { body: { name: "x" } })).not.toHaveProperty("body");
  });

  it("CORE-5.4 merges fixedBody over the user's body, and the fixed values win", () => {
    const a = action({
      method: "PUT",
      path: "/holds/{thing_id}",
      params: { path: z.object({ thing_id: z.string() }), body: z.object({ note: z.string() }) },
      fixedBody: { void_me: true },
    });
    expect(buildRequest(a, { path: { thing_id: "AU1" }, body: { note: "x", void_me: false } }).body).toEqual({
      note: "x",
      void_me: true,
    });
  });

  it("CORE-5.4 sends fixedBody alone when the action has no body schema", () => {
    const a = action({ method: "POST", path: "/things/{thing_id}/checks", fixedBody: {} });
    expect(buildRequest(a, { path: { thing_id: "TH1" }, body: { sneaky: 1 } }).body).toEqual({});
  });

  it("CORE-5.4 merges the extraBodyField object into the body; named fields win", () => {
    const a = action({
      method: "POST",
      path: "/profiles",
      params: { body: z.object({ fixed_fee: z.number(), more: z.record(z.string(), z.unknown()).optional() }) },
      extraBodyField: "more",
    });
    expect(buildRequest(a, { body: { fixed_fee: 30, more: { fixed_fee: 99, jcb_fixed_fee: 5 } } }).body).toEqual({
      fixed_fee: 30,
      jcb_fixed_fee: 5,
    });
    expect(buildRequest(a, { body: { fixed_fee: 30 } }).body).toEqual({ fixed_fee: 30 });
  });

  it("CORE-5.9 marks multipart actions' requests, and only when there is a body", () => {
    const a = action({ method: "POST", path: "/things/{thing_id}/files", bodyEncoding: "multipart", params: {
      path: z.object({ thing_id: z.string() }),
      body: z.object({ file: z.unknown() }),
    } });
    expect(buildRequest(a, { path: { thing_id: "T1" }, body: { file: { name: "a" } } }).encoding).toBe("multipart");
    expect(buildRequest(a, { path: { thing_id: "T1" } })).not.toHaveProperty("encoding");
  });

  it("does not mutate the input", () => {
    const input = Object.freeze({ path: Object.freeze({ thing_id: "TH1" }) });
    expect(() => buildRequest(action(), input)).not.toThrow();
  });
});

describe("pathPlaceholders", () => {
  it("lists placeholders in order", () => {
    expect(pathPlaceholders("/a/{x}/b/{y_2}")).toEqual(["x", "y_2"]);
    expect(pathPlaceholders("/a")).toEqual([]);
  });
});
