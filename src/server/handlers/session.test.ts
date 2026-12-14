import { describe, expect, it } from "vitest";
import { FAKE_GOOD_CREDENTIALS, createFakeProvider } from "@/core/testing/fake-provider";
import { IDLE_TIMEOUT_MS, SESSION_COOKIE } from "../session";
import { apiRequest, cookieFrom, testDeps } from "../testing";
import { endSession, getSessionStatus, startSession } from "./session";

const KEY = FAKE_GOOD_CREDENTIALS.apiKey;

function start(deps: ReturnType<typeof testDeps>["deps"], body: unknown, origin?: string | null) {
  return startSession(apiRequest("/api/session", { method: "POST", body, origin }), deps);
}

describe("POST /api/session", () => {
  it("CORE-2.3 CORE-2.4 verifies credentials and starts a session", async () => {
    const { deps, logLines } = testDeps();
    const res = await start(deps, { providerId: "fake", credentials: FAKE_GOOD_CREDENTIALS });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      providerId: "fake",
      info: { environment: "test", label: "fake…123", attributes: {} },
    });
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toMatch(new RegExp(`^${SESSION_COOKIE}=`));
    expect(cookie).toContain("HttpOnly");
    expect(logLines.map((l) => JSON.parse(l).event)).toEqual(["session.start"]);
  });

  it("CORE-3.1 CORE-3.2 never returns or logs the credentials", async () => {
    const { deps, logLines } = testDeps();
    const res = await start(deps, { providerId: "fake", credentials: FAKE_GOOD_CREDENTIALS });
    expect(await res.clone().text()).not.toContain(KEY);
    expect(res.headers.get("set-cookie")).not.toContain(KEY);
    expect(logLines.join("")).not.toContain(KEY);
  });

  it("CORE-2.5 rejects invalid credentials with the reason", async () => {
    const { deps } = testDeps();
    const res = await start(deps, { providerId: "fake", credentials: { apiKey: "wrong", environment: "test" } });
    expect(res.status).toBe(401);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect((await res.json()).error).toMatchObject({
      code: "verification_failed",
      message: "Invalid API key",
      detail: { category: "invalid_credentials" },
    });
  });

  it("CORE-3.4 redacts secrets a provider echoes in its error", async () => {
    const leaky = createFakeProvider();
    leaky.verify = async (creds) => ({
      ok: false,
      error: { category: "forbidden", messages: [`key ${creds.apiKey} lacks access`], raw: { key: creds.apiKey } },
    });
    const { deps, logLines } = testDeps({ providers: [leaky] });
    const res = await start(deps, { providerId: "fake", credentials: FAKE_GOOD_CREDENTIALS });
    expect(res.status).toBe(403);
    const text = await res.text();
    expect(text).not.toContain(KEY);
    expect(text).toContain("key •••• lacks access");
    expect(logLines.join("")).not.toContain(KEY);
  });

  it("CORE-2.5 reports an unreachable provider", async () => {
    const down = createFakeProvider();
    down.verify = async () => {
      throw new TypeError("fetch failed");
    };
    const { deps } = testDeps({ providers: [down] });
    const res = await start(deps, { providerId: "fake", credentials: FAKE_GOOD_CREDENTIALS });
    expect(res.status).toBe(502);
    expect((await res.json()).error.detail.category).toBe("network");
  });

  it("CORE-2.5 returns field errors for missing credential fields", async () => {
    const { deps } = testDeps();
    const res = await start(deps, { providerId: "fake", credentials: { environment: "test" } });
    expect(res.status).toBe(422);
    expect((await res.json()).error.fields).toHaveProperty(["credentials.apiKey"]);
  });

  it("rejects a malformed body, unknown provider and unavailable provider", async () => {
    const { deps } = testDeps({ providers: [createFakeProvider(), { ...createFakeProvider(), id: "soon", available: false }] });
    expect((await start(deps, "not json")).status).toBe(400);
    expect((await start(deps, { providerId: "nope", credentials: {} })).status).toBe(404);
    expect((await start(deps, { providerId: "soon", credentials: FAKE_GOOD_CREDENTIALS })).status).toBe(400);
  });

  it("CORE-3.6 rejects a cross-origin or origin-less request", async () => {
    const { deps } = testDeps();
    const body = { providerId: "fake", credentials: FAKE_GOOD_CREDENTIALS };
    expect((await start(deps, body, "https://evil.example")).status).toBe(403);
    expect((await start(deps, body, null)).status).toBe(403);
  });
});

describe("GET /api/session", () => {
  async function connected() {
    const t = testDeps();
    const res = await start(t.deps, { providerId: "fake", credentials: FAKE_GOOD_CREDENTIALS });
    return { ...t, cookie: cookieFrom(res) };
  }

  it("CORE-2.6 reports the connected provider and non-secret info", async () => {
    const { deps, cookie } = await connected();
    const res = await getSessionStatus(apiRequest("/api/session", { cookie }), deps);
    expect(await res.json()).toEqual({
      connected: true,
      providerId: "fake",
      info: { environment: "test", label: "fake…123", attributes: {} },
    });
  });

  it("CORE-3.3 refreshes the idle timer on use", async () => {
    const { deps, cookie, advance } = await connected();
    advance(IDLE_TIMEOUT_MS - 1000);
    const refreshed = cookieFrom(await getSessionStatus(apiRequest("/api/session", { cookie }), deps));
    advance(IDLE_TIMEOUT_MS - 1000);
    const res = await getSessionStatus(apiRequest("/api/session", { cookie: refreshed }), deps);
    expect((await res.json()).connected).toBe(true);
  });

  it("CORE-3.3 ends an idle session and clears the cookie", async () => {
    const { deps, cookie, advance } = await connected();
    advance(IDLE_TIMEOUT_MS + 1);
    const res = await getSessionStatus(apiRequest("/api/session", { cookie }), deps);
    expect(await res.json()).toEqual({ connected: false, expired: true });
    expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("reports no session without a cookie", async () => {
    const { deps } = testDeps();
    expect(await (await getSessionStatus(apiRequest("/api/session"), deps)).json()).toEqual({ connected: false });
  });
});

describe("DELETE /api/session", () => {
  it("CORE-2.7 clears the session cookie", async () => {
    const { deps } = testDeps();
    const cookie = cookieFrom(await start(deps, { providerId: "fake", credentials: FAKE_GOOD_CREDENTIALS }));
    const res = await endSession(apiRequest("/api/session", { method: "DELETE", cookie }), deps);
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("CORE-3.6 rejects a cross-origin disconnect", async () => {
    const { deps } = testDeps();
    const res = await endSession(apiRequest("/api/session", { method: "DELETE", origin: "https://evil.example" }), deps);
    expect(res.status).toBe(403);
  });
});
