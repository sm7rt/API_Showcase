import { describe, expect, it } from "vitest";
import { z } from "zod";
import { providers } from "@/providers";
import type { ActionDef } from "./provider";
import { checkProvider, checkRegistry } from "./registry-check";
import { createFakeProvider } from "./testing/fake-provider";

function withActions(actions: ActionDef[]) {
  return createFakeProvider({ actions });
}

function base(overrides: Partial<ActionDef> = {}): ActionDef {
  return {
    id: "x.get",
    name: "Get x",
    description: "",
    category: "X",
    kind: "read",
    method: "GET",
    path: "/x/{x_id}",
    params: { path: z.object({ x_id: z.string() }) },
    ...overrides,
  };
}

describe("registry", () => {
  it("CORE-7.4 every registered provider and action passes the checks", () => {
    expect(checkRegistry(providers)).toEqual([]);
  });

  it("CORE-7.4 the fake provider passes the checks", () => {
    expect(checkProvider(createFakeProvider())).toEqual([]);
  });

  it("CORE-7.4 rejects duplicate provider ids", () => {
    expect(checkRegistry([createFakeProvider(), createFakeProvider()])).toContain(
      'registry: duplicate provider id "fake"',
    );
  });
});

describe("checkProvider", () => {
  const problemsFor = (action: ActionDef) => checkProvider(withActions([action]));

  it("CORE-7.4 rejects duplicate action ids", () => {
    expect(checkProvider(withActions([base(), base()]))).toContainEqual(
      expect.stringContaining('duplicate id "x.get"'),
    );
  });

  it("CORE-7.4 rejects a placeholder with no path param", () => {
    expect(problemsFor(base({ params: {} }))).toContainEqual(
      expect.stringContaining("path placeholder {x_id} has no params.path entry"),
    );
  });

  it("CORE-7.4 rejects a path param with no placeholder", () => {
    expect(problemsFor(base({ path: "/x" }))).toContainEqual(
      expect.stringContaining("params.path.x_id has no {x_id} in the path"),
    );
  });

  it("CORE-7.4 rejects a schema that cannot become JSON Schema", () => {
    const action = base({ method: "POST", path: "/x", params: { body: z.object({ when: z.date() }) } });
    expect(problemsFor(action)).toContainEqual(expect.stringContaining("params.body cannot become JSON Schema"));
  });

  it("CORE-7.4 rejects path or query params that are not z.object()", () => {
    const action = base({ path: "/x", params: { query: z.string() as unknown as z.ZodObject } });
    expect(problemsFor(action)).toContainEqual(expect.stringContaining("params.query must be z.object()"));
  });

  it("CORE-7.4 rejects list hints on actions that change data", () => {
    const action = base({ kind: "write", method: "POST", path: "/x", params: {}, result: { listPath: "items" } });
    expect(problemsFor(action)).toContainEqual(expect.stringContaining("only for read actions"));
  });

  it("CORE-6.10 accepts list hints on a read-only query served over POST", () => {
    const action = base({ method: "POST", path: "/x", params: {}, result: { listPath: "items", pagination: "cursor" } });
    expect(problemsFor(action)).toEqual([]);
  });

  it("CORE-7.4 rejects columns without listPath", () => {
    const action = base({ result: { columns: [{ key: "id", label: "ID" }] } });
    expect(problemsFor(action)).toContainEqual(expect.stringContaining("need listPath"));
  });

  it("CORE-7.4 rejects links to unknown actions or missing params", () => {
    const unknown = base({ result: { links: [{ field: "y", actionId: "nope", param: "y_id" }] } });
    expect(problemsFor(unknown)).toContainEqual(expect.stringContaining('unknown action "nope"'));

    const badParam = base({ result: { links: [{ field: "y", actionId: "x.get", param: "y_id" }] } });
    expect(problemsFor(badParam)).toContainEqual(expect.stringContaining('no path parameter "y_id"'));
  });

  it("CORE-7.4 rejects malformed ids and empty names", () => {
    const problems = problemsFor(base({ id: "Bad Id", name: " ", category: "" }));
    expect(problems).toContainEqual(expect.stringContaining("id must be dot-separated"));
    expect(problems).toContainEqual(expect.stringContaining("name is required"));
    expect(problems).toContainEqual(expect.stringContaining("category is required"));
  });

  it("CORE-7.4 rejects provider-level problems", () => {
    const provider = { ...createFakeProvider(), id: "Fake Provider", environments: [] };
    const problems = checkProvider(provider);
    expect(problems).toContainEqual(expect.stringContaining("id: must be lower-case"));
    expect(problems).toContainEqual(expect.stringContaining("environments: at least one is required"));
  });
});
