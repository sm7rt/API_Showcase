import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { checkProvider } from "@/core/registry-check";
import { getProvider } from "@/providers";
import { executeAction } from "@/server/handlers/execute";
import { startSession } from "@/server/handlers/session";
import { apiRequest, cookieFrom, testDeps } from "@/server/testing";
import { shopify } from ".";
import { APP_INPUT, GRAPHQL_URL, setupShopifyServer, storeAnswer, tokenEndpoint } from "./test-server";

const server = setupShopifyServer();

describe("Shopify provider", () => {
  it("CORE-7.3 is registered and CORE-7.4 passes the registry checks", () => {
    expect(getProvider("shopify")).toBe(shopify);
    expect(checkProvider(shopify)).toEqual([]);
  });
});

/** The real server pipeline: session route → execute route → client → (mocked) network. */
describe("Shopify end to end (mocked network)", () => {
  type Sent = { query: string; variables?: Record<string, unknown> };
  const reply = (make: (sent: Sent) => object) =>
    server.use(http.post(GRAPHQL_URL, async ({ request }) => HttpResponse.json(make((await request.json()) as Sent))));

  async function connect() {
    server.use(tokenEndpoint().handler);
    reply(() => storeAnswer());
    const t = testDeps({ providers: [shopify] });
    const res = await startSession(
      apiRequest("/api/session", { method: "POST", body: { providerId: "shopify", credentials: APP_INPUT } }),
      t.deps,
    );
    expect(res.status).toBe(200);
    const cookie = cookieFrom(res);
    const run = async (actionId: string, body: unknown = { params: { body: {} } }) =>
      (
        await executeAction(
          apiRequest(`/api/providers/shopify/actions/${actionId}/execute`, { method: "POST", body, cookie }),
          t.deps,
          "shopify",
          actionId,
        )
      ).json();
    return { ...t, run, session: await res.json() };
  }

  it("SHOP-2.6 connecting shows the store's name and no part of a secret", async () => {
    const { session, logLines } = await connect();
    expect(session.info).toEqual({ environment: "live", label: "My Store", attributes: { domain: "my-store.myshopify.com" } });
    expect(JSON.stringify(session) + logLines.join("")).not.toMatch(/shpss_|shpat_/);
  });

  it("SHOP-4.1 lists products and pages with the cursor", async () => {
    const { run } = await connect();
    const seen: unknown[] = [];
    reply(({ variables }) => {
      seen.push(variables);
      const last = !!variables?.after;
      return { data: { products: { nodes: [{ id: `gid://shopify/Product/${seen.length}` }], pageInfo: { hasNextPage: !last, endCursor: "C1" } } } };
    });
    const params = { body: { first: 1, query: "status:active" } };
    const first = await run("products", { params });
    expect(first).toMatchObject({ ok: true, items: [{ id: "gid://shopify/Product/1" }], cursor: { next: "C1" } });
    const second = await run("products", { params, cursor: { after: "C1" } });
    expect(second.cursor).toBeUndefined();
    expect(seen).toEqual([
      { first: 1, query: "status:active" },
      { first: 1, query: "status:active", after: "C1" },
    ]);
  });

  it("SHOP-5.1 SHOP-5.3 shows a missing access scope as a failure, though Shopify answers 200", async () => {
    const { run } = await connect();
    reply(() => ({ data: null, errors: [{ message: "Access denied for orders field.", extensions: { code: "ACCESS_DENIED" } }] }));
    const result = await run("orders");
    expect(result).toMatchObject({ ok: false, status: 200, error: { category: "forbidden" } });
    expect(result.error.messages).toContain("Access denied for orders field.");
  });

  it("SHOP-3.7 refuses a mutation in the query box without calling Shopify", async () => {
    const { run } = await connect();
    let calls = 0;
    reply(() => ({ data: { calls: ++calls } }));
    const refused = await run("graphql.query", { params: { body: { query: "mutation { x }" } } });
    expect(refused.error).toMatchObject({ code: "invalid_input", fields: { "body.query": [expect.stringContaining("Only queries")] } });
    expect(calls).toBe(0);
    expect(await run("graphql.query", { params: { body: { query: "{ shop { name } }" } } })).toMatchObject({ ok: true, data: { data: { calls: 1 } } });
  });

  it("CORE-3.4 never returns the client secret or the fetched token", async () => {
    const { run, logLines } = await connect();
    reply(() => ({ errors: [{ message: "bad shpat_fetched_1 and shpss_secret_0123" }] }));
    expect(JSON.stringify(await run("shop")) + logLines.join("")).not.toMatch(/shpat_fetched|shpss_secret/);
  });
});
