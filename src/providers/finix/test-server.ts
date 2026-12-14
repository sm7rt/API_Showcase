/** Shared MSW server for Finix tests. Any request without a handler fails the test. */
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll } from "vitest";

export const SANDBOX_URL = "https://finix.sandbox-payments-api.com";

export function setupFinixServer() {
  const server = setupServer();
  beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
  afterEach(() => server.resetHandlers());
  afterAll(() => server.close());
  return server;
}
