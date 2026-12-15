import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { checkProvider } from "@/core/registry-check";
import { getProvider } from "@/providers";
import { executeAction } from "@/server/handlers/execute";
import { startSession } from "@/server/handlers/session";
import { apiRequest, cookieFrom, testDeps } from "@/server/testing";
import { mailgun } from ".";
import { basicAuth } from "./client";
import { US_URL, setupMailgunServer } from "./test-server";

const server = setupMailgunServer();
const CREDS = { apiKey: "key-secret-0123456789", region: "us" };

describe("Mailgun provider", () => {
  it("CORE-7.3 is registered and CORE-7.4 passes the registry checks", () => {
    expect(getProvider("mailgun")).toBe(mailgun);
    expect(checkProvider(mailgun)).toEqual([]);
  });
});

/** The real server pipeline: session route → execute route → client → (mocked) network. */
describe("Mailgun end to end (mocked network)", () => {
  async function connect() {
    server.use(http.get(`${US_URL}/v4/domains`, () => HttpResponse.json({ total_count: 1, items: [{ name: "a.com" }] })));
    const t = testDeps({ providers: [mailgun] });
    const res = await startSession(
      apiRequest("/api/session", { method: "POST", body: { providerId: "mailgun", credentials: CREDS } }),
      t.deps,
    );
    expect(res.status).toBe(200);
    const cookie = cookieFrom(res);
    const run = async (actionId: string, body: unknown) =>
      (
        await executeAction(
          apiRequest(`/api/providers/mailgun/actions/${actionId}/execute`, { method: "POST", body, cookie }),
          t.deps,
          "mailgun",
          actionId,
        )
      ).json();
    return { ...t, run, session: await res.json() };
  }

  it("MG-2.5 connecting shows the region and no part of the key", async () => {
    const { session, logLines } = await connect();
    expect(session).toEqual({ providerId: "mailgun", info: { environment: "us", label: "API key", attributes: {} } });
    expect(logLines.join("")).not.toContain(CREDS.apiKey);
  });

  it("MG-4.1 MG-4.2 pages domains by offset", async () => {
    const { run } = await connect();
    const seen: string[] = [];
    server.use(
      http.get(`${US_URL}/v4/domains`, ({ request }) => {
        seen.push(new URL(request.url).search);
        return HttpResponse.json({ total_count: 2, items: [{ name: `d${seen.length}.com` }] });
      }),
    );
    const first = await run("domains.list", { params: { query: { limit: 1 } } });
    expect(first).toMatchObject({ ok: true, items: [{ name: "d1.com" }], cursor: { next: "skip:1" } });
    const second = await run("domains.list", { params: { query: { limit: 1 } }, cursor: { after: first.cursor.next } });
    expect(second.cursor).toBeUndefined();
    expect(seen).toEqual(["?limit=1", "?limit=1&skip=1"]);
  });

  it("CORE-6.10 searches logs over POST and pages with the token", async () => {
    const { run } = await connect();
    const bodies: unknown[] = [];
    server.use(
      http.post(`${US_URL}/v1/analytics/logs`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ items: [{ event: "failed" }], pagination: { next: "T2" } });
      }),
    );
    const params = { body: { pagination: { limit: 1 } } };
    const first = await run("logs.list", { params });
    expect(first).toMatchObject({ ok: true, items: [{ event: "failed" }], cursor: { next: "token:T2" } });
    await run("logs.list", { params, cursor: { after: first.cursor.next } });
    expect(bodies[1]).toEqual({ duration: "1d", pagination: { limit: 1, token: "T2" } });
  });

  it("MG-5.3 a refused action names the key's role as the likely cause", async () => {
    const { run } = await connect();
    server.use(http.get(`${US_URL}/v5/users`, () => HttpResponse.json({ message: "Forbidden" }, { status: 403 })));
    const result = await run("users.list", { params: {} });
    expect(result).toMatchObject({ ok: false, status: 403, error: { category: "forbidden" } });
    expect(result.error.messages[0]).toContain("Your key's role may not allow it");
  });

  it("CORE-3.4 never returns the key or the Basic auth value", async () => {
    const { run, logLines } = await connect();
    const basic = basicAuth({ apiKey: CREDS.apiKey });
    server.use(http.get(`${US_URL}/v1/keys`, () => HttpResponse.json({ message: `${CREDS.apiKey} ${basic}` }, { status: 400 })));
    const text = JSON.stringify(await run("keys.list", { params: {} })) + logLines.join("");
    expect(text).not.toContain(CREDS.apiKey);
    expect(text).not.toContain(basic);
  });
});
