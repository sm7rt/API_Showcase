/** Credential verification (SHOP-2): reads the store and the app's access scopes. */
import type { VerifyResult } from "@/core/provider";
import { GRAPHQL_PATH, send } from "./client";
import type { ShopifyCredentials } from "./credentials";
import { isFailure, normalizeError } from "./errors";

const QUERY = `query verify {
  shop { name myshopifyDomain plan { partnerDevelopment } }
  currentAppInstallation { accessScopes { handle } }
}`;

interface VerifyData {
  shop?: { name?: string; myshopifyDomain?: string; plan?: { partnerDevelopment?: boolean } };
  currentAppInstallation?: { accessScopes?: { handle: string }[] } | null;
}

export async function verify(creds: ShopifyCredentials, signal: AbortSignal): Promise<VerifyResult> {
  const res = await send({ method: "POST", path: GRAPHQL_PATH, query: {}, body: { query: QUERY } }, creds, signal);
  if (res.status !== 200 || isFailure(res)) return { ok: false, error: normalizeError(res) };

  const data = (res.body as { data?: VerifyData } | null)?.data;
  if (!data?.shop) {
    return { ok: false, error: { category: "upstream", messages: ["Shopify sent an answer this app doesn't understand."], raw: res.body } };
  }
  // SHOP-2.4: a live store must not get past the live safeguards.
  if (creds.storeType === "development" && data.shop.plan?.partnerDevelopment !== true) {
    return {
      ok: false,
      error: { category: "validation", messages: ["This isn't a development store. Choose Live store as the store type."] },
    };
  }
  const scopes = data.currentAppInstallation?.accessScopes ?? [];
  return {
    ok: true,
    info: {
      environment: creds.storeType,
      label: data.shop.name || creds.store,
      attributes: { domain: data.shop.myshopifyDomain ?? `${creds.store}.myshopify.com` },
    },
    // SHOP-2.5
    ...(scopes.length === 0
      ? { warning: "The app has no access scopes on this store, so most actions will fail. Add scopes to the app in the Dev Dashboard." }
      : {}),
  };
}
