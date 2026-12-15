import { describe, expect, it } from "vitest";
import { z } from "zod";
import { fileSchema } from "@/core/files";
import { TimeoutError } from "@/core/errors";
import type { Provider, ProviderRequest, RawResponse } from "@/core/provider";
import { FAKE_GOOD_CREDENTIALS, createFakeProvider, fakeActions } from "@/core/testing/fake-provider";
import { apiRequest, cookieFrom, testDeps } from "../testing";
import { executeAction } from "./execute";
import { startSession } from "./session";

const KEY = FAKE_GOOD_CREDENTIALS.apiKey;

async function setup(
  respond?: (req: ProviderRequest) => RawResponse | Promise<RawResponse>,
  actions = fakeActions,
  nextCursor?: Provider["nextCursor"],
) {
  const sent: ProviderRequest[] = [];
  const provider = createFakeProvider({
    actions,
    nextCursor,
    respond: async (req) => {
      sent.push(req);
      return respond ? respond(req) : { status: 200, headers: {}, body: {} };
    },
  });
  const t = testDeps({ providers: [provider] });
  const cookie = cookieFrom(
    await startSession(
      apiRequest("/api/session", { method: "POST", body: { providerId: "fake", credentials: FAKE_GOOD_CREDENTIALS } }),
      t.deps,
    ),
  );
  t.logLines.length = 0;
  const run = (actionId: string, body: unknown = { params: {} }, origin?: string | null) =>
    executeAction(
      apiRequest(`/api/providers/fake/actions/${actionId}/execute`, { method: "POST", body, cookie, origin }),
      t.deps,
      "fake",
      actionId,
    );
  return { ...t, run, sent };
}

describe("POST /api/providers/:id/actions/:actionId/execute", () => {
  it("CORE-6.1 CORE-6.3 runs a list action and returns status, request ID, data and items", async () => {
    const page = { items: [{ id: "TH1", owner: "OW1" }], next: "cur-2" };
    const { run, sent } = await setup(() => ({ status: 200, headers: {}, body: page, requestId: "req-1" }));
    const res = await run("things.list");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      status: 200,
      durationMs: 0,
      requestId: "req-1",
      request: { method: "GET", path: "/things", query: { limit: "20" } },
      data: page,
      items: page.items,
      cursor: { next: "cur-2" },
    });
    expect(sent).toHaveLength(1);
  });

  it("CORE-5.3 applies schema defaults and fills path parameters", async () => {
    const { run, sent } = await setup();
    await run("things.get", { params: { path: { thing_id: "TH 1/2" } } });
    expect(sent[0]).toEqual({ method: "GET", path: "/things/TH%201%2F2", query: {} });
  });

  it("CORE-5.3 rejects invalid input with field errors and does not call the provider", async () => {
    const { run, sent } = await setup();
    const res = await run("things.create", { params: { body: { name: "" } } });
    expect(res.status).toBe(422);
    const { error } = await res.json();
    expect(error.code).toBe("invalid_input");
    expect(Object.keys(error.fields)).toEqual(["body.name"]);

    const missing = await run("things.get", { params: {} });
    expect(Object.keys((await missing.json()).error.fields)).toEqual(["path.thing_id"]);
    const outOfRange = await run("things.list", { params: { query: { limit: 500 } } });
    expect(Object.keys((await outOfRange.json()).error.fields)).toEqual(["query.limit"]);
    expect(sent).toHaveLength(0);
  });

  it("CORE-6.4 sends the cursor for the next page", async () => {
    const { run, sent } = await setup();
    await run("things.list", { params: {}, cursor: { after: "cur-2" } });
    expect(sent[0].query).toEqual({ limit: "20", after: "cur-2" });
  });

  it("CORE-6.4 gives nextCursor the request as sent, cursor included", async () => {
    const { run } = await setup(undefined, fakeActions, (_res, req) => ({ next: `${req.query.after}+${req.query.limit}` }));
    const result = await (await run("things.list", { params: {}, cursor: { after: "20" } })).json();
    expect(result.cursor).toEqual({ next: "20+20" });
  });

  it("CORE-6.10 returns items and a cursor for a read-only query served over POST", async () => {
    const query = { ...fakeActions[0], method: "POST" as const, params: { body: z.object({ limit: z.number().default(5) }) } };
    const { run, sent } = await setup(() => ({ status: 200, headers: {}, body: { items: [{ id: "TH1" }], next: "c2" } }), [query]);
    const result = await (await run("things.list", { params: { body: {} } })).json();
    expect(sent[0]).toMatchObject({ method: "POST", body: { limit: 5 } });
    expect(result).toMatchObject({ ok: true, items: [{ id: "TH1" }], cursor: { next: "c2" } });
  });

  it("ignores a cursor for actions without pagination", async () => {
    const { run, sent } = await setup();
    await run("things.get", { params: { path: { thing_id: "TH1" } }, cursor: { after: "x" } });
    expect(sent[0].query).toEqual({});
  });

  it("CORE-6.3 returns an empty list when the page has no list key", async () => {
    const { run } = await setup(() => ({ status: 200, headers: {}, body: { page: {} } }));
    expect((await (await run("things.list")).json()).items).toEqual([]);
  });

  it("CORE-6.5 returns a provider error as a failed result with the normalized error", async () => {
    const { run } = await setup(() => ({ status: 404, headers: {}, body: { message: "no such thing" }, requestId: "r" }));
    const res = await run("things.get", { params: { path: { thing_id: "TH9" } } });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      ok: false,
      status: 404,
      requestId: "r",
      error: { category: "not_found", messages: ["HTTP 404"], raw: { message: "no such thing" } },
    });
  });

  it("CORE-5.8 reports a timeout with status 0", async () => {
    const { run } = await setup(() => {
      throw new TimeoutError(60_000);
    });
    expect(await (await run("things.list")).json()).toMatchObject({
      ok: false,
      status: 0,
      error: { category: "timeout", messages: ["The provider did not respond within 60 seconds."] },
    });
  });

  it("CORE-6.5 reports an unreachable provider", async () => {
    const { run } = await setup(() => {
      throw new TypeError("fetch failed");
    });
    expect((await (await run("things.list")).json()).error.category).toBe("network");
  });

  it("CORE-3.4 redacts credentials the provider echoes back", async () => {
    const { run } = await setup(() => ({ status: 401, headers: {}, body: { message: `bad key ${KEY}` } }));
    const text = await (await run("things.list")).text();
    expect(text).not.toContain(KEY);
    expect(text).toContain("bad key ••••");
  });

  it("CORE-3.7 masks sensitive body fields in the returned request but sends them in full", async () => {
    const create = fakeActions.find((a) => a.id === "things.create")!;
    const { run, sent, logLines } = await setup(undefined, [{ ...create, sensitive: ["name"] }]);
    const res = await run("things.create", { params: { body: { name: "4111111111111111" } } });
    const result = await res.json();
    expect(sent[0].body).toEqual({ name: "4111111111111111" });
    expect(result.request.body).toEqual({ name: "••••1111" });
    expect(JSON.stringify(result) + logLines.join("")).not.toContain("4111111111111111");
  });

  it("CORE-5.9 sends an uploaded file to the provider but returns only its name, type and size", async () => {
    const create = fakeActions.find((a) => a.id === "things.create")!;
    const upload = { ...create, bodyEncoding: "multipart" as const, params: { body: z.object({ file: fileSchema() }) } };
    const { run, sent } = await setup(undefined, [upload]);
    const file = { name: "a.txt", type: "text/plain", size: 3, data: "YWJj" };
    const result = await (await run("things.create", { params: { body: { file } } })).json();
    expect(sent[0]).toMatchObject({ encoding: "multipart", body: { file } });
    expect(result.request).toMatchObject({ encoding: "multipart", body: { file: { name: "a.txt", type: "text/plain", size: 3 } } });
    expect(JSON.stringify(result)).not.toContain("YWJj");
  });

  it("CORE-5.9 refuses a file over 10 MB before calling the provider", async () => {
    const create = fakeActions.find((a) => a.id === "things.create")!;
    const upload = { ...create, bodyEncoding: "multipart" as const, params: { body: z.object({ file: fileSchema() }) } };
    const { run, sent } = await setup(undefined, [upload]);
    const res = await run("things.create", { params: { body: { file: { name: "big", type: "", size: 11 * 1024 * 1024, data: "YWJj" } } } });
    expect(res.status).toBe(422);
    expect((await res.json()).error.fields["body.file.size"]).toEqual(["Files can be at most 10 MB"]);
    expect(sent).toHaveLength(0);
  });

  it("CORE-6.8 returns a downloaded file instead of JSON data", async () => {
    const get = fakeActions.find((a) => a.id === "things.get")!;
    const file = { name: "a.pdf", type: "application/pdf", size: 3, data: "YWJj" };
    const { run } = await setup(() => ({ status: 200, headers: {}, body: null, file }), [{ ...get, download: true }]);
    const result = await (await run("things.get", { params: { path: { thing_id: "TH1" } } })).json();
    expect(result).toMatchObject({ ok: true, status: 200, file });
    expect(result).not.toHaveProperty("data");
  });

  it("CORE-6.8 refuses a downloaded file over 10 MB", async () => {
    const get = fakeActions.find((a) => a.id === "things.get")!;
    const file = { name: "big.zip", type: "application/zip", size: 11 * 1024 * 1024, data: "" };
    const { run } = await setup(() => ({ status: 200, headers: {}, body: null, file }), [{ ...get, download: true }]);
    const result = await (await run("things.get", { params: { path: { thing_id: "TH1" } } })).json();
    expect(result).toMatchObject({ ok: false, status: 200, error: { category: "upstream" } });
    expect(result).not.toHaveProperty("file");
  });

  it("NFR-5 logs provider, action, status, duration and request ID, never inputs", async () => {
    const { run, logLines } = await setup(() => ({ status: 201, headers: {}, body: {}, requestId: "req-9" }));
    await run("things.create", { params: { body: { name: "private-customer-name" } } });
    expect(logLines).toHaveLength(1);
    expect(JSON.parse(logLines[0])).toEqual({
      time: expect.any(String),
      level: "info",
      event: "action.run",
      provider: "fake",
      action: "things.create",
      ok: true,
      status: 201,
      durationMs: 0,
      requestId: "req-9",
    });
    expect(logLines.join("")).not.toContain("private-customer-name");
    expect(logLines.join("")).not.toContain(KEY);
  });

  it("CORE-3.3 refreshes the session cookie", async () => {
    const { run } = await setup();
    expect((await run("things.list")).headers.get("set-cookie")).toMatch(/^apishow_session=/);
  });

  it("CORE-4.4 refuses an unavailable action", async () => {
    const blocked = [{ ...fakeActions[1], availableTo: () => ({ ok: false as const, reason: "Not for you" }) }];
    const { run, sent } = await setup(undefined, blocked);
    const res = await run("things.get", { params: { path: { thing_id: "TH1" } } });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatchObject({ code: "action_unavailable", message: "Not for you" });
    expect(sent).toHaveLength(0);
  });

  it("rejects unknown actions, malformed bodies and cross-origin requests", async () => {
    const { run } = await setup();
    expect((await run("nope")).status).toBe(404);
    expect((await run("things.list", "not json")).status).toBe(400);
    expect((await run("things.list", { params: {} }, "https://evil.example")).status).toBe(403);
  });

  it("requires a session", async () => {
    const t = testDeps();
    const res = await executeAction(
      apiRequest("/x", { method: "POST", body: { params: {} } }),
      t.deps,
      "fake",
      "things.list",
    );
    expect(res.status).toBe(401);
  });
});
