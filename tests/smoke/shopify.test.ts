/**
 * SHOP-7.3: opt-in, read-only smoke test against a real Shopify store.
 *
 *   SHOPIFY_STORE=my-store SHOPIFY_CLIENT_ID=... SHOPIFY_CLIENT_SECRET=... npm run test:smoke
 *   SHOPIFY_STORE=my-store SHOPIFY_ACCESS_TOKEN=... npm run test:smoke
 *
 * Runs the list actions that need no input, one record each. A missing access scope
 * counts as a pass, but never for the shop action.
 */
import { describe, expect, it } from "vitest";
import { buildRequest } from "@/core/build-request";
import type { ActionDef } from "@/core/provider";
import { getAtPath } from "@/core/result";
import { shopify } from "@/providers/shopify";
import { shopifyCredentialsSchema } from "@/providers/shopify/credentials";

const store = process.env.SHOPIFY_STORE;
const creds = () =>
  shopifyCredentialsSchema.parse({
    store,
    storeType: "live",
    clientId: process.env.SHOPIFY_CLIENT_ID,
    clientSecret: process.env.SHOPIFY_CLIENT_SECRET,
    accessToken: process.env.SHOPIFY_ACCESS_TOKEN,
  });
const signal = () => AbortSignal.timeout(30_000);

/** The input to run an action with, or undefined when it needs something we don't have. */
function inputFor(action: ActionDef): unknown {
  const body = action.params.body as { shape?: object; safeParse(v: unknown): { success: boolean; data?: unknown } } | undefined;
  if (!body) return {};
  const parsed = body.safeParse("first" in (body.shape ?? {}) ? { first: 1 } : {});
  return parsed.success ? parsed.data : undefined;
}

const runnable = shopify.actions.flatMap((action) => {
  if (action.kind !== "read") return [];
  const input = action.result?.listPath || action.id === "shop" ? inputFor(action) : undefined;
  return input ? [[action.id, action, input] as const] : [];
});

async function run(action: ActionDef, input: unknown) {
  const res = await shopify.send(buildRequest(action, { body: input }), creds(), signal());
  const error = res.status !== 200 || shopify.isFailure!(res) ? shopify.normalizeError(res, { environment: "live", label: "", attributes: {} }) : undefined;
  return { res, error };
}

describe.skipIf(!store)("Shopify smoke test", () => {
  it("only runs read actions", () => {
    expect(runnable.every(([, a]) => a.kind === "read")).toBe(true);
  });

  it("SHOP-2.1 verifies the credentials", async () => {
    const result = await shopify.verify(creds(), signal());
    expect(result.ok, JSON.stringify(result.error?.messages)).toBe(true);
  });

  it.each(runnable)("SHOP-7.3 %s responds", async (id, action, input) => {
    const { res, error } = await run(action, input);
    if (error) {
      expect(id === "shop" ? "shop must work" : error.category, `${id}: ${error.messages.join(" ")}`).toBe("forbidden");
      return;
    }
    if (!action.result?.listPath) return;
    const list = getAtPath(res.body, action.result.listPath);
    expect(list === null || list === undefined || Array.isArray(list), `${id} list path`).toBe(true);
  });

  it("design §7.5 the largest lists stay under the query cost limit at 100 records", async () => {
    for (const id of ["orders", "draft_orders", "products", "customers"]) {
      const { error } = await run(shopify.actions.find((a) => a.id === id)!, { first: 100 });
      expect(error?.category === "forbidden" ? [] : (error?.messages ?? []), id).toEqual([]);
    }
  });
});
