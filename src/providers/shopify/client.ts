/** Shopify Admin GraphQL client (SHOP-1.4, 1.5, 5.6). */
import type { ProviderRequest, RawResponse } from "@/core/provider";
import { storeUrl, type ShopifyCredentials } from "./credentials";
import generated from "./generated.json";
import { toRawResponse } from "./response";
import { forgetToken, getToken } from "./token";

/** Every action posts here; the version is the one the queries were generated for. */
export const GRAPHQL_PATH = `/admin/api/${generated.apiVersion}/graphql.json`;

export async function send(req: ProviderRequest, creds: ShopifyCredentials, signal: AbortSignal): Promise<RawResponse> {
  const first = await getToken(creds, signal);
  if ("refused" in first) return first.refused;
  const res = await post(req, creds, first.token, signal);
  if (res.status !== 401 || !first.cached) return res;

  // SHOP-5.6: a 401 comes before anything runs, so repeating the call is safe, once, with a new token.
  forgetToken(creds);
  const second = await getToken(creds, signal);
  return "refused" in second ? second.refused : post(req, creds, second.token, signal);
}

async function post(req: ProviderRequest, creds: ShopifyCredentials, token: string, signal: AbortSignal): Promise<RawResponse> {
  const res = await fetch(`${storeUrl(creds)}${req.path}`, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json", Accept: "application/json", "X-Shopify-Access-Token": token },
    body: JSON.stringify(req.body),
    // SHOP-1.4: following a redirect would carry the token to another host.
    redirect: "error",
  });
  return toRawResponse(res);
}
