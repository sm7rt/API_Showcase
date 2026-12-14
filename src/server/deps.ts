/**
 * What the API handlers need from the outside world, passed in so tests can
 * swap each piece (fake provider, fixed clock, captured logs).
 */
import type { Provider } from "@/core/provider";
import { providers } from "@/providers";
import { getEnv } from "./env";
import { logger, type Logger } from "./logger";

export interface ServerDeps {
  providers: readonly Provider[];
  /** Read lazily, so routes that need no secret can be prerendered at build time. */
  secret(): string;
  now(): number;
  logger: Logger;
}

export const serverDeps: ServerDeps = {
  providers,
  secret: () => getEnv().SESSION_SECRET,
  now: () => Date.now(),
  logger,
};
