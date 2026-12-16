/**
 * Access tokens (SHOP-1.5). Apps from the Dev Dashboard exchange their client ID and
 * secret for a token that lasts 24 hours. It is kept in server memory only.
 */
import { createHash } from "node:crypto";
import type { RawResponse } from "@/core/provider";
import { storeUrl, type ShopifyCredentials } from "./credentials";
import { toRawResponse } from "./response";

interface CachedToken {
  token: string;
  expiresAt: number;
}

const cache = new Map<string, CachedToken>();

/** Renew a little early, so a token can't expire on the way. */
const EARLY_MS = 5 * 60_000;

const keyOf = (creds: ShopifyCredentials) =>
  createHash("sha256").update(JSON.stringify([creds.store, creds.clientId, creds.clientSecret])).digest("hex");

/** A token that still works, or undefined. */
function cachedToken(creds: ShopifyCredentials): string | undefined {
  const entry = cache.get(keyOf(creds));
  return entry && entry.expiresAt > Date.now() ? entry.token : undefined;
}

export function forgetToken(creds: ShopifyCredentials): void {
  cache.delete(keyOf(creds));
}

/** The token to send, and whether it may be stale; or Shopify's refusal. */
export type TokenResult = { token: string; cached: boolean } | { refused: RawResponse };

export async function getToken(creds: ShopifyCredentials, signal: AbortSignal): Promise<TokenResult> {
  if (creds.accessToken) return { token: creds.accessToken, cached: false };
  const known = cachedToken(creds);
  if (known) return { token: known, cached: true };

  const res = await fetch(`${storeUrl(creds)}/admin/oauth/access_token`, {
    method: "POST",
    signal,
    headers: { Accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
    }),
    redirect: "error",
  });
  const raw = await toRawResponse(res);
  const body = raw.body as { access_token?: unknown; expires_in?: unknown } | null;
  if (raw.status !== 200 || typeof body?.access_token !== "string") {
    // Never pass on a body that holds a token but isn't a usable answer.
    return { refused: typeof body?.access_token === "undefined" ? raw : { ...raw, body: null } };
  }
  const lifetime = typeof body.expires_in === "number" ? body.expires_in * 1000 : 0;
  const now = Date.now();
  for (const [key, entry] of cache) if (entry.expiresAt <= now) cache.delete(key);
  cache.set(keyOf(creds), { token: body.access_token, expiresAt: now + lifetime - EARLY_MS });
  return { token: body.access_token, cached: false };
}

/** CORE-3.4: everything secret about a session, including a token it fetched. */
export function secretsOf(creds: ShopifyCredentials): string[] {
  return [creds.clientSecret, creds.accessToken, cache.get(keyOf(creds))?.token ?? ""].filter(Boolean);
}
