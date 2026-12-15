/**
 * The Finix provider through the real server pipeline: session route → execute
 * route → Finix client → (mocked) network, using responses recorded from the
 * public Sandbox.
 */
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { executeAction } from "@/server/handlers/execute";
import { startSession } from "@/server/handlers/session";
import { apiRequest, cookieFrom, testDeps } from "@/server/testing";
import { finix } from ".";
import error403 from "./fixtures/error-403.json";
import identitiesList from "./fixtures/identities-list.json";
import transfersList from "./fixtures/transfers-list.json";
import { SANDBOX_URL, setupFinixServer } from "./test-server";

const server = setupFinixServer();
const CREDS = { username: "US6RE3TRcse4wjkgDCkaLckN", password: "sandbox-password-123", environment: "sandbox" };

async function connect() {
  server.use(
    http.get(`${SANDBOX_URL}/identities`, () =>
      HttpResponse.json(identitiesList, { headers: { "finix-apiuser-role": "ROLE_PARTNER" } }),
    ),
  );
  const t = testDeps({ providers: [finix] });
  const res = await startSession(
    apiRequest("/api/session", { method: "POST", body: { providerId: "finix", credentials: CREDS } }),
    t.deps,
  );
  expect(res.status).toBe(200);
  const cookie = cookieFrom(res);
  const run = (actionId: string, body: unknown) =>
    executeAction(
      apiRequest(`/api/providers/finix/actions/${actionId}/execute`, { method: "POST", body, cookie }),
      t.deps,
      "finix",
      actionId,
    );
  return { ...t, run, session: await res.json() };
}

describe("Finix end to end (mocked network)", () => {
  it("FINIX-2.2 connecting shows the masked username and role", async () => {
    const { session } = await connect();
    expect(session).toEqual({
      providerId: "finix",
      info: { environment: "sandbox", label: "US6R…ckN", attributes: { role: "ROLE_PARTNER" } },
    });
  });

  it("FINIX-4.1 FINIX-4.2 FINIX-4.3 lists transfers with items, next cursor and request ID", async () => {
    const { run } = await connect();
    let query: URLSearchParams | undefined;
    server.use(
      http.get(`${SANDBOX_URL}/transfers`, ({ request }) => {
        query = new URL(request.url).searchParams;
        return HttpResponse.json(transfersList, { headers: { "x-request-id": "req-abc" } });
      }),
    );
    const result = await (await run("transfers.list", { params: { query: { limit: 2 } }, cursor: { after: "TRprev" } })).json();
    expect(query?.get("limit")).toBe("2");
    expect(query?.get("after_cursor")).toBe("TRprev");
    expect(result).toMatchObject({
      ok: true,
      status: 200,
      requestId: "req-abc",
      items: transfersList._embedded.transfers,
      cursor: { next: transfersList.page.next_cursor },
      request: { method: "GET", path: "/transfers", query: { limit: "2", after_cursor: "TRprev" } },
    });
  });

  it("FINIX-5.3 a 403 comes back as access denied naming the role", async () => {
    const { run } = await connect();
    server.use(http.get(`${SANDBOX_URL}/webhooks`, () => HttpResponse.json(error403, { status: 403 })));
    const result = await (await run("webhooks.list", { params: {} })).json();
    expect(result).toMatchObject({ ok: false, status: 403, error: { category: "forbidden" } });
    expect(result.error.messages[0]).toBe(
      "Access denied: your API key (role ROLE_PARTNER) is not allowed to perform this action.",
    );
  });

  it("FINIX-3.2 voids an authorization with the fixed body, even if the browser sends another", async () => {
    const { run } = await connect();
    let sent: { method: string; contentType: string | null; body: unknown } | undefined;
    server.use(
      http.put(`${SANDBOX_URL}/authorizations/AU1`, async ({ request }) => {
        sent = { method: request.method, contentType: request.headers.get("content-type"), body: await request.json() };
        return HttpResponse.json({ id: "AU1", is_void: true, void_state: "PENDING" });
      }),
    );
    const res = await run("authorizations.void", {
      params: { path: { authorization_id: "AU1" }, body: { capture_amount: 100 } },
    });
    expect(sent).toEqual({
      method: "PUT",
      contentType: "application/json",
      body: { void_me: true },
    });
    expect(await res.json()).toMatchObject({ ok: true, status: 200, data: { is_void: true } });
  });

  it("FINIX-3.2 FINIX-3.5 a sale with a fractional amount never reaches Finix", async () => {
    const { run } = await connect();
    const res = await run("transfers.create", {
      params: { body: { merchant: "MU1", source: "PI1", amount: 10.5 } },
    });
    expect(res.status).toBe(422);
    expect((await res.json()).error.fields).toHaveProperty(["body.amount"]);
  });

  it("FINIX-3.2 cancelling a subscription handles Finix's empty 204", async () => {
    const { run } = await connect();
    let method: string | undefined;
    server.use(
      http.delete(`${SANDBOX_URL}/subscriptions/subscription_1`, ({ request }) => {
        method = request.method;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const res = await run("subscriptions.cancel", { params: { path: { subscription_id: "subscription_1" } } });
    expect(method).toBe("DELETE");
    const result = await res.json();
    expect(result).toMatchObject({ ok: true, status: 204, request: { method: "DELETE", path: "/subscriptions/subscription_1" } });
    expect(result.error).toBeUndefined();
  });

  it("CORE-3.4 never returns the password or Basic auth value", async () => {
    const { run, logLines } = await connect();
    const basic = Buffer.from(`${CREDS.username}:${CREDS.password}`).toString("base64");
    server.use(
      http.get(`${SANDBOX_URL}/transfers/TR1`, () =>
        HttpResponse.json({ echoed: `${CREDS.password} / Basic ${basic}` }, { status: 400 }),
      ),
    );
    const text = await (await run("transfers.get", { params: { path: { transfer_id: "TR1" } } })).text();
    expect(text).not.toContain(CREDS.password);
    expect(text).not.toContain(basic);
    expect(logLines.join("")).not.toContain(CREDS.password);
  });
});
