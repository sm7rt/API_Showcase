import { describe, expect, it } from "vitest";
import { z } from "zod";
import { FAKE_GOOD_CREDENTIALS, createFakeProvider, fakeActions } from "@/core/testing/fake-provider";
import { IDLE_TIMEOUT_MS } from "../session";
import { apiRequest, cookieFrom, testDeps } from "../testing";
import { listActions, summarizeAction } from "./actions";
import { startSession } from "./session";

async function connect(t: ReturnType<typeof testDeps>) {
  const res = await startSession(
    apiRequest("/api/session", { method: "POST", body: { providerId: "fake", credentials: FAKE_GOOD_CREDENTIALS } }),
    t.deps,
  );
  return cookieFrom(res);
}

describe("summarizeAction", () => {
  const info = { environment: "test", label: "x", attributes: {} };
  const base = fakeActions.find((a) => a.id === "things.create")!;

  it("CORE-5.4 passes fixedBody through for the request preview", () => {
    expect(summarizeAction({ ...base, fixedBody: { void_me: true } }, info).fixedBody).toEqual({ void_me: true });
    expect(summarizeAction(base, info)).not.toHaveProperty("fixedBody");
    expect(summarizeAction({ ...base, extraBodyField: "more" }, info).extraBodyField).toBe("more");
  });

  it("CORE-5.1 keeps the x-generate hint in the JSON Schema", () => {
    const action = { ...base, params: { body: z.object({ idempotency_id: z.string().meta({ "x-generate": "uuid" }) }) } };
    expect(summarizeAction(action, info).params.body).toMatchObject({
      properties: { idempotency_id: { type: "string", "x-generate": "uuid" } },
    });
  });
});

describe("GET /api/providers/:id/actions", () => {
  it("CORE-4.1 CORE-4.2 lists every action with kind, method, path and JSON Schema params", async () => {
    const t = testDeps();
    const cookie = await connect(t);
    const res = await listActions(apiRequest("/api/providers/fake/actions", { cookie }), t.deps, "fake");
    expect(res.status).toBe(200);
    const { actions } = await res.json();
    expect(actions.map((a: { id: string }) => a.id)).toEqual(fakeActions.map((a) => a.id));

    const list = actions.find((a: { id: string }) => a.id === "things.list");
    expect(list).toMatchObject({
      name: "List things",
      category: "Things",
      kind: "read",
      method: "GET",
      path: "/things",
      availability: { ok: true },
      result: { listPath: "items", pagination: "cursor" },
    });
    expect(list.params.query).toMatchObject({
      type: "object",
      properties: { limit: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
    });
    // A field with a default is optional in the form.
    expect(list.params.query.required ?? []).not.toContain("limit");
  });

  it("CORE-4.4 marks actions unavailable with the reason instead of hiding them", async () => {
    const provider = createFakeProvider({
      actions: [
        {
          ...fakeActions[1],
          availableTo: (s) => (s.environment === "prod" ? { ok: true } : { ok: false, reason: "Production only" }),
        },
      ],
    });
    const t = testDeps({ providers: [provider] });
    const cookie = await connect(t);
    const { actions } = await (await listActions(apiRequest("/x", { cookie }), t.deps, "fake")).json();
    expect(actions[0].availability).toEqual({ ok: false, reason: "Production only" });
  });

  it("requires a session for that provider", async () => {
    const t = testDeps({ providers: [createFakeProvider(), { ...createFakeProvider(), id: "other" }] });
    expect((await listActions(apiRequest("/x"), t.deps, "fake")).status).toBe(401);
    const cookie = await connect(t);
    const wrong = await listActions(apiRequest("/x", { cookie }), t.deps, "other");
    expect(wrong.status).toBe(403);
    expect((await wrong.json()).error.code).toBe("wrong_provider");
    expect((await listActions(apiRequest("/x", { cookie }), t.deps, "nope")).status).toBe(404);
  });

  it("CORE-3.3 rejects an idle session as expired", async () => {
    const t = testDeps();
    const cookie = await connect(t);
    t.advance(IDLE_TIMEOUT_MS + 1);
    const res = await listActions(apiRequest("/x", { cookie }), t.deps, "fake");
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("session_expired");
  });

  it("does not leak Zod internals or functions", async () => {
    const provider = createFakeProvider({
      actions: [{ ...fakeActions[0], params: { query: z.object({ q: z.string().describe("Search text") }) } }],
    });
    const t = testDeps({ providers: [provider] });
    const cookie = await connect(t);
    const text = await (await listActions(apiRequest("/x", { cookie }), t.deps, "fake")).text();
    expect(text).toContain('"description":"Search text"');
    expect(text).not.toContain("_zod");
  });
});
