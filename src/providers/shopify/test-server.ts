/** Shared MSW server and fake store for Shopify tests. Any request without a handler fails the test. */
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll } from "vitest";
import { GRAPHQL_PATH } from "./client";
import { shopifyCredentialsSchema } from "./credentials";
import { forgetToken } from "./token";

export const STORE = "https://my-store.myshopify.com";
export const GRAPHQL_URL = `${STORE}${GRAPHQL_PATH}`;
export const TOKEN_URL = `${STORE}/admin/oauth/access_token`;

export const APP_INPUT = { store: "my-store", storeType: "live", clientId: "client-1", clientSecret: "shpss_secret_0123" };
export const TOKEN_INPUT = { store: "my-store", storeType: "live", accessToken: "shpat_token_0123" };
export const APP = shopifyCredentialsSchema.parse(APP_INPUT);
export const LEGACY = shopifyCredentialsSchema.parse(TOKEN_INPUT);

export function setupShopifyServer() {
  const server = setupServer();
  beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
  afterEach(() => {
    server.resetHandlers();
    forgetToken(APP);
  });
  afterAll(() => server.close());
  return server;
}

/** Issues shpat_1, shpat_2, … and counts the exchanges. */
export function tokenEndpoint(expiresIn = 86399) {
  const bodies: string[] = [];
  const handler = http.post(TOKEN_URL, async ({ request }) => {
    bodies.push(await request.text());
    return HttpResponse.json({ access_token: `shpat_fetched_${bodies.length}`, scope: "read_products", expires_in: expiresIn });
  });
  return { handler, bodies };
}

export const storeAnswer = ({ dev = false, scopes = ["read_products"] } = {}) => ({
  data: {
    shop: { name: "My Store", myshopifyDomain: "my-store.myshopify.com", plan: { partnerDevelopment: dev } },
    currentAppInstallation: { accessScopes: scopes.map((handle) => ({ handle })) },
  },
});
