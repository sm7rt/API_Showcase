import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GRAPHQL_PATH, send } from "./client";
import { APP, GRAPHQL_URL, LEGACY, TOKEN_URL, setupShopifyServer, tokenEndpoint } from "./test-server";
import { secretsOf } from "./token";

const server = setupShopifyServer();
const signal = AbortSignal.timeout(5000);
const REQUEST = { method: "POST" as const, path: GRAPHQL_PATH, query: {}, body: { query: "{ shop { name } }", variables: {} } };

/** Records the token of each call; the first `refuse` calls get a 401. */
function api(refuse = 0) {
  const tokens: (string | null)[] = [];
  const handler = http.post(GRAPHQL_URL, async ({ request }) => {
    tokens.push(request.headers.get("x-shopify-access-token"));
    return tokens.length <= refuse
      ? HttpResponse.json({ errors: "Invalid API key or access token" }, { status: 401 })
      : HttpResponse.json({ data: await request.json() }, { headers: { "x-request-id": "req-1" } });
  });
  return { handler, tokens };
}

afterEach(() => vi.useRealTimers());

describe("Shopify client", () => {
  it("SHOP-1.1 sends an entered access token as it is, and returns the request ID", async () => {
    const { handler, tokens } = api();
    server.use(handler);
    const res = await send(REQUEST, LEGACY, signal);
    expect(GRAPHQL_PATH).toBe("/admin/api/2026-10/graphql.json");
    expect(res).toMatchObject({ status: 200, requestId: "req-1", body: { data: REQUEST.body } });
    expect(tokens).toEqual(["shpat_token_0123"]);
  });

  it("SHOP-1.5 exchanges the client ID and secret once and reuses the token", async () => {
    const { handler, tokens } = api();
    const exchange = tokenEndpoint();
    server.use(handler, exchange.handler);
    await send(REQUEST, APP, signal);
    await send(REQUEST, APP, signal);
    expect(exchange.bodies).toEqual(["grant_type=client_credentials&client_id=client-1&client_secret=shpss_secret_0123"]);
    expect(tokens).toEqual(["shpat_fetched_1", "shpat_fetched_1"]);
  });

  it("SHOP-1.5 gets a new token before the old one expires", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { handler, tokens } = api();
    server.use(handler, tokenEndpoint().handler);
    await send(REQUEST, APP, signal);
    vi.setSystemTime(Date.now() + (24 * 60 - 4) * 60_000);
    await send(REQUEST, APP, signal);
    expect(tokens).toEqual(["shpat_fetched_1", "shpat_fetched_2"]);
  });

  it("SHOP-1.5 SHOP-5.6 after a 401 on a kept token, renews it and repeats the call once", async () => {
    const exchange = tokenEndpoint();
    const first = api();
    server.use(first.handler, exchange.handler);
    await send(REQUEST, APP, signal);

    const second = api(1);
    server.use(second.handler);
    expect((await send(REQUEST, APP, signal)).status).toBe(200);
    expect(second.tokens).toEqual(["shpat_fetched_1", "shpat_fetched_2"]);

    const third = api(9);
    server.use(third.handler);
    expect((await send(REQUEST, APP, signal)).status).toBe(401);
    expect(third.tokens).toHaveLength(2);
  });

  it("SHOP-5.6 doesn't repeat a call for a new or an entered token, or after any other failure", async () => {
    const refused = api(9);
    server.use(refused.handler, tokenEndpoint().handler);
    expect((await send(REQUEST, APP, signal)).status).toBe(401);
    expect((await send(REQUEST, LEGACY, signal)).status).toBe(401);
    expect(refused.tokens).toHaveLength(2);

    let calls = 0;
    server.use(
      http.post(GRAPHQL_URL, () => {
        calls++;
        return new HttpResponse("oops", { status: 500 });
      }),
    );
    expect(await send(REQUEST, APP, signal)).toMatchObject({ status: 500, body: null });
    expect(calls).toBe(1);
  });

  it("SHOP-2.2 returns the refusal of a token exchange, as JSON or from an HTML page", async () => {
    server.use(http.post(TOKEN_URL, () => HttpResponse.json({ error: "invalid_client" }, { status: 401 })));
    expect(await send(REQUEST, APP, signal)).toMatchObject({ status: 401, body: { error: "invalid_client" } });
    const page = "<html><p>Oauth error app_not_installed: The application is not installed on this shop.</p></html>";
    server.use(http.post(TOKEN_URL, () => new HttpResponse(page, { status: 400 })));
    expect((await send(REQUEST, APP, signal)).body).toEqual({
      error: "app_not_installed",
      error_description: "The application is not installed on this shop.",
    });
  });

  it("SHOP-1.4 never follows a redirect", async () => {
    server.use(http.post(GRAPHQL_URL, () => HttpResponse.redirect("https://evil.example/", 307)));
    await expect(send(REQUEST, LEGACY, signal)).rejects.toThrow();
  });

  it("CORE-3.4 lists the secrets to redact, including the fetched token", async () => {
    expect(secretsOf(LEGACY)).toEqual(["shpat_token_0123"]);
    expect(secretsOf(APP)).toEqual(["shpss_secret_0123"]);
    server.use(api().handler, tokenEndpoint().handler);
    await send(REQUEST, APP, signal);
    expect(secretsOf(APP)).toEqual(["shpss_secret_0123", "shpat_fetched_1"]);
  });
});
