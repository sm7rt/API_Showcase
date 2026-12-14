/** Logic used by the UI components: filtering, grouping, links, previews and input collection. */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createFakeProvider } from "@/core/testing/fake-provider";
import { summarizeAction, type ActionSummary } from "@/server/handlers/actions";
import { filterActions, groupByCategory } from "./action-catalog";
import { collectInput } from "./action-runner";
import { queryString } from "./request-preview";
import { linkFor } from "./result-view";
import { fieldsOf, initialValues, type JsonSchema } from "@/lib/schema-form";

const session = { environment: "test", label: "x", attributes: {} };
const actions: ActionSummary[] = createFakeProvider().actions.map((a) => summarizeAction(a, session));

describe("catalog", () => {
  it("CORE-4.3 filters by words across name, description, category and path", () => {
    expect(filterActions(actions, "thing", "all").map((a) => a.id)).toEqual([
      "things.list",
      "things.get",
      "things.create",
      "things.delete",
    ]);
    expect(filterActions(actions, "get owner", "all").map((a) => a.id)).toEqual(["owners.get"]);
    expect(filterActions(actions, "/owners", "all")).toHaveLength(1);
    expect(filterActions(actions, "nothing-matches", "all")).toEqual([]);
  });

  it("CORE-4.3 filters by kind", () => {
    expect(filterActions(actions, "", "destructive").map((a) => a.id)).toEqual(["things.delete"]);
    expect(filterActions(actions, "", "write").map((a) => a.id)).toEqual(["things.create"]);
  });

  it("CORE-4.1 groups by category in catalog order", () => {
    expect(groupByCategory(actions).map(([c, list]) => [c, list.length])).toEqual([
      ["Things", 4],
      ["Owners", 1],
    ]);
  });
});

describe("result links", () => {
  const ctx = { providerId: "fake", links: [{ field: "owner", actionId: "owners.get", param: "owner_id" }] };

  it("CORE-6.6 links an ID field to its Get action with the ID filled in", () => {
    expect(linkFor(ctx, "owner", "OW 1")).toBe("/fake/owners.get?owner_id=OW+1");
  });

  it("does not link other fields or non-string values", () => {
    expect(linkFor(ctx, "name", "OW1")).toBeUndefined();
    expect(linkFor(ctx, "owner", null)).toBeUndefined();
    expect(linkFor(ctx, "owner", "")).toBeUndefined();
  });
});

describe("request preview", () => {
  it("CORE-5.4 shows the query string readably, repeating array keys", () => {
    expect(queryString({ limit: "5", "created_at.gte": "2026-12-01T00:00:00.000Z", type: ["A", "B"] })).toBe(
      "?limit=5&created_at.gte=2026-12-01T00:00:00.000Z&type=A&type=B",
    );
    expect(queryString({})).toBe("");
  });
});

describe("collectInput", () => {
  const action = summarizeAction(
    {
      id: "x.get",
      name: "x",
      description: "",
      category: "X",
      kind: "read",
      method: "GET",
      path: "/x/{x_id}",
      params: {
        path: z.object({ x_id: z.string().min(1) }),
        query: z.object({ limit: z.number().int().max(100).default(20) }),
      },
    },
    session,
  );
  const fields = {
    path: fieldsOf(action.params.path as JsonSchema),
    query: fieldsOf(action.params.query as JsonSchema),
  };

  it("CORE-5.3 returns typed input when every section is valid", () => {
    const values = { path: { x_id: "X1" }, query: initialValues(fields.query) };
    expect(collectInput(action, fields, values)).toEqual({
      ok: true,
      input: { path: { x_id: "X1" }, query: { limit: 20 } },
    });
  });

  it("CORE-5.3 returns field errors from every section", () => {
    const result = collectInput(action, fields, { path: {}, query: { limit: "500" } });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors).sort()).toEqual(["path.x_id", "query.limit"]);
  });

  it("reports unparseable numbers against the field", () => {
    const result = collectInput(action, fields, { path: { x_id: "X1" }, query: { limit: "ten" } });
    expect(result).toEqual({ ok: false, errors: { "query.limit": ["must be a number"] } });
  });
});
