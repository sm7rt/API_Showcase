/** The Shopify provider. See specs/providers/shopify/. */
import type { Provider } from "@/core/provider";
import { shopifyActions } from "./actions";
import { send } from "./client";
import { SHOPIFY_STORE_TYPES, environmentOf, shopifyCredentialFields, shopifyCredentialsSchema, type ShopifyCredentials } from "./credentials";
import { isFailure, normalizeError } from "./errors";
import { applyCursor, nextCursor } from "./paging";
import { secretsOf } from "./token";
import { verify } from "./verify";

export const shopify: Provider<ShopifyCredentials> = {
  id: "shopify",
  name: "Shopify",
  description: "Online store: products, orders, customers, inventory, discounts, markets and more.",
  logo: "/providers/shopify.svg",
  available: true,
  credentialFields: shopifyCredentialFields,
  credentialsSchema: shopifyCredentialsSchema,
  environments: [...SHOPIFY_STORE_TYPES],
  actions: shopifyActions,
  environmentOf,
  verify,
  send,
  isFailure,
  normalizeError,
  nextCursor,
  applyCursor,
  secretsOf,
};
