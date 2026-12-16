import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { APP, GRAPHQL_URL, LEGACY, TOKEN_URL, setupShopifyServer, storeAnswer } from "./test-server";
import { verify } from "./verify";

const server = setupShopifyServer();
const signal = AbortSignal.timeout(5000);
const answer = (body: object, status = 200) => server.use(http.post(GRAPHQL_URL, () => HttpResponse.json(body, { status })));

describe("Shopify verification", () => {
  it("SHOP-2.1 SHOP-2.6 reads the store and shows its name", async () => {
    let query = "";
    server.use(
      http.post(GRAPHQL_URL, async ({ request }) => {
        query = ((await request.json()) as { query: string }).query;
        return HttpResponse.json(storeAnswer());
      }),
    );
    expect(await verify(LEGACY, signal)).toEqual({
      ok: true,
      info: { environment: "live", label: "My Store", attributes: { domain: "my-store.myshopify.com" } },
    });
    expect(query).toMatch(/^query /);
  });

  it("SHOP-2.2 says why the token exchange failed", async () => {
    server.use(http.post(TOKEN_URL, () => HttpResponse.json({ error: "shop_not_permitted" }, { status: 400 })));
    const result = await verify(APP, signal);
    expect(result).toMatchObject({ ok: false, error: { messages: [expect.stringContaining("same Shopify organization")] } });
  });

  it("SHOP-2.3 rejects a token Shopify doesn't accept, and an unknown store", async () => {
    answer({ errors: "Invalid API key or access token" }, 401);
    expect(await verify(LEGACY, signal)).toMatchObject({ ok: false, error: { category: "invalid_credentials" } });
    answer({ errors: "Not Found" }, 404);
    expect(await verify(LEGACY, signal)).toMatchObject({ ok: false, error: { category: "not_found" } });
  });

  it("SHOP-2.4 refuses a live store entered as a development store, but not the reverse", async () => {
    answer(storeAnswer({ dev: false }));
    const result = await verify({ ...LEGACY, storeType: "development" }, signal);
    expect(result).toMatchObject({ ok: false, error: { messages: [expect.stringContaining("isn't a development store")] } });
    answer(storeAnswer({ dev: true }));
    expect(await verify({ ...LEGACY, storeType: "development" }, signal)).toMatchObject({ ok: true, info: { environment: "development" } });
    expect(await verify(LEGACY, signal)).toMatchObject({ ok: true, info: { environment: "live" } });
  });

  it("SHOP-2.5 warns when the app has no access scopes", async () => {
    answer(storeAnswer({ scopes: [] }));
    expect(await verify(LEGACY, signal)).toMatchObject({ ok: true, warning: expect.stringContaining("no access scopes") });
  });

  it("SHOP-2.1 doesn't accept an answer without a store", async () => {
    answer({ data: {} });
    expect(await verify(LEGACY, signal)).toMatchObject({ ok: false, error: { category: "upstream" } });
  });
});
