import { describe, expect, it } from "vitest";
import { environmentOf, shopifyCredentialFields, shopifyCredentialsSchema, storeUrl } from "./credentials";
import { APP, APP_INPUT, TOKEN_INPUT } from "./test-server";

const problems = (input: unknown) => {
  const parsed = shopifyCredentialsSchema.safeParse(input);
  return parsed.success ? [] : parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
};

describe("Shopify credentials", () => {
  it.each(["my-store", " My-Store.myshopify.com ", "https://my-store.myshopify.com/admin", "my-store.myshopify.com/"])(
    "SHOP-1.1 reads the store name from %j",
    (store) => {
      expect(shopifyCredentialsSchema.parse({ ...APP_INPUT, store }).store).toBe("my-store");
    },
  );

  it.each(["", "evil.com", "a@evil.com", "my store", "x#", "evil.com?.myshopify.com", "a:b", "-a", "a.b.myshopify.com", "evil.com\\"])(
    "SHOP-1.4 refuses %j, so credentials can't go to another host",
    (store) => {
      expect(problems({ ...APP_INPUT, store })).toEqual([expect.stringContaining("store: Enter the store's myshopify.com name")]);
    },
  );

  it("SHOP-1.4 builds the host from the store name only", () => {
    expect(storeUrl(APP)).toBe("https://my-store.myshopify.com");
  });

  it("SHOP-1.2 needs the client ID and secret, or a token, not both", () => {
    const base = { store: "my-store", storeType: "live" };
    expect(problems(APP_INPUT)).toEqual([]);
    expect(problems(TOKEN_INPUT)).toEqual([]);
    expect(problems(base)).toEqual(["clientId: Fill in the client ID and secret, or an access token"]);
    expect(problems({ ...base, clientId: "c" })).toEqual(["clientSecret: Client secret is required with a client ID"]);
    expect(problems({ ...base, clientSecret: "s" })).toEqual(["clientId: Client ID is required with a client secret"]);
    expect(problems({ ...APP_INPUT, accessToken: "t" })).toEqual([expect.stringContaining("accessToken: Fill in either")]);
  });

  it("SHOP-1.6 only a live store counts as production", () => {
    expect(environmentOf(APP)).toMatchObject({ id: "live", production: true });
    expect(environmentOf({ ...APP, storeType: "development" })).toMatchObject({ id: "development", production: false });
  });

  it("SHOP-1.1 SHOP-1.3 marks the secrets, offers Live first, and explains every field", () => {
    expect(shopifyCredentialFields.filter((f) => f.type === "secret").map((f) => f.name)).toEqual(["clientSecret", "accessToken"]);
    expect(shopifyCredentialFields.find((f) => f.name === "storeType")?.options?.[0].value).toBe("live");
    expect(shopifyCredentialFields.every((f) => f.help)).toBe(true);
  });
});
