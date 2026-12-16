/**
 * The provider registry (CORE-7.3). Adding a platform means adding its module
 * under src/providers/<name>/ and one entry here; nothing else changes.
 */
import type { Provider } from "@/core/provider";
import { finix } from "./finix";
import { mailgun } from "./mailgun";
import { shopify } from "./shopify";

export const providers: readonly Provider[] = [finix, mailgun, shopify];

export function getProvider(id: string): Provider | undefined {
  return providers.find((p) => p.id === id);
}
