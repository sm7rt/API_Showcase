/** GraphQL actions in the core: request building and registry checks. */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { buildRequest } from "./build-request";
import type { ActionDef } from "./provider";
import { checkProvider } from "./registry-check";
import { createFakeProvider } from "./testing/fake-provider";

const thing: ActionDef = {
  id: "thing",
  name: "Get a thing",
  description: "Fetch one thing.",
  category: "Things",
  kind: "read",
  method: "POST",
  path: "/graphql.json",
  graphql: "query thing($id: ID!) {\n  thing(id: $id) { id }\n}",
  params: { body: z.object({ id: z.string() }) },
};

const problems = (...actions: ActionDef[]) => checkProvider(createFakeProvider({ actions }));

describe("GraphQL actions", () => {
  it("CORE-5.14 sends the document with the form's values as variables", () => {
    expect(buildRequest(thing, { body: { id: "T1" } })).toEqual({
      method: "POST",
      path: "/graphql.json",
      query: {},
      body: { query: thing.graphql, variables: { id: "T1" } },
    });
    expect(buildRequest({ ...thing, params: {} }).body).toEqual({ query: thing.graphql, variables: {} });
  });

  it("CORE-5.14 the registry check rejects options that would change the body", () => {
    expect(problems(thing)).toEqual([]);
    for (const extra of [{ fixedBody: { a: 1 } }, { extraBodyField: "x" }, { bodyEncoding: "form" as const }]) {
      expect(problems({ ...thing, ...extra })).toEqual([expect.stringContaining("can't be combined")]);
    }
    expect(problems({ ...thing, method: "GET" })).toEqual([expect.stringContaining("must use POST")]);
  });

  it("CORE-6.6 a link can fill a variable, which must exist", () => {
    const list = (param: string): ActionDef => ({ ...thing, id: "things", result: { links: [{ field: "id", actionId: "thing", param }] } });
    expect(problems(thing, list("id"))).toEqual([]);
    expect(problems(thing, list("thing_id"))).toEqual([expect.stringContaining('has no variable "thing_id"')]);
  });
});
