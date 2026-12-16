/** Shopify credentials and store types (SHOP-1.1–1.4, 1.6). */
import { z } from "zod";
import type { CredentialField, EnvironmentDef } from "@/core/provider";

export const SHOPIFY_STORE_TYPES = [
  { id: "live", label: "Live", production: true },
  { id: "development", label: "Development", production: false },
] as const satisfies readonly EnvironmentDef[];

/** "https://My-Store.myshopify.com/admin" → "my-store" */
const storeName = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/\.myshopify\.com$/, "");

const optionalSecret = z.string().trim().default("");

export const shopifyCredentialsSchema = z
  .object({
    /** SHOP-1.4: becomes part of the host, so nothing but a plain store name is accepted. */
    store: z
      .string()
      .transform(storeName)
      .pipe(z.string().regex(/^[a-z0-9][a-z0-9-]*$/, { error: "Enter the store's myshopify.com name, e.g. my-store" })),
    storeType: z.enum(["live", "development"]),
    clientId: optionalSecret,
    clientSecret: optionalSecret,
    accessToken: optionalSecret,
  })
  // SHOP-1.2
  .superRefine((c, ctx) => {
    const problem = (field: string, message: string) => ctx.addIssue({ code: "custom", path: [field], message });
    if (c.accessToken && (c.clientId || c.clientSecret)) {
      problem("accessToken", "Fill in either the client ID and secret or an access token, not both");
    } else if (!c.accessToken && !c.clientId && !c.clientSecret) {
      problem("clientId", "Fill in the client ID and secret, or an access token");
    } else if (!c.accessToken && !c.clientId) {
      problem("clientId", "Client ID is required with a client secret");
    } else if (!c.accessToken && !c.clientSecret) {
      problem("clientSecret", "Client secret is required with a client ID");
    }
  });

export type ShopifyCredentials = z.infer<typeof shopifyCredentialsSchema>;

/** SHOP-1.1, 1.3 */
export const shopifyCredentialFields: CredentialField[] = [
  {
    name: "store",
    label: "Store",
    type: "text",
    required: true,
    help: "The store's myshopify.com name, e.g. my-store or my-store.myshopify.com.",
  },
  {
    name: "storeType",
    label: "Store type",
    type: "select",
    required: true,
    options: SHOPIFY_STORE_TYPES.map((t) => ({ value: t.id, label: `${t.label} store` })),
    help: "Choose Development store only for a test store made in the Dev Dashboard or a partner account.",
  },
  {
    name: "clientId",
    label: "Client ID",
    type: "text",
    required: false,
    help: "In Shopify's Dev Dashboard, open your app → Settings. The app must be installed on the store, and both must belong to the same Shopify organization.",
  },
  {
    name: "clientSecret",
    label: "Client secret",
    type: "secret",
    required: false,
    help: "On the same Settings page as the client ID.",
  },
  {
    name: "accessToken",
    label: "Admin API access token",
    type: "secret",
    required: false,
    help: "Instead of the client ID and secret, for an app created in the Shopify admin before 2026. It starts with shpat_.",
  },
];

export function environmentOf(creds: ShopifyCredentials): EnvironmentDef {
  return SHOPIFY_STORE_TYPES.find((t) => t.id === creds.storeType)!;
}

export const storeUrl = (creds: Pick<ShopifyCredentials, "store">) => `https://${creds.store}.myshopify.com`;
