/** Helpers for handler tests. */
import type { Provider } from "@/core/provider";
import { createFakeProvider } from "@/core/testing/fake-provider";
import type { ServerDeps } from "./deps";
import { createLogger } from "./logger";

export const TEST_ORIGIN = "http://localhost:3000";
export const TEST_SECRET = "handler-test-secret-at-least-32-characters";

export function testDeps(overrides: { providers?: Provider[]; now?: () => number } = {}) {
  const logLines: string[] = [];
  let clock = 1_800_000_000_000;
  const deps: ServerDeps = {
    providers: overrides.providers ?? [createFakeProvider()],
    secret: () => TEST_SECRET,
    now: overrides.now ?? (() => clock),
    logger: createLogger({ minLevel: "debug", write: (line) => logLines.push(line) }),
  };
  return {
    deps,
    logLines,
    advance(ms: number) {
      clock += ms;
    },
  };
}

export function apiRequest(
  path: string,
  init: { method?: string; body?: unknown; cookie?: string; origin?: string | null } = {},
): Request {
  const headers = new Headers();
  const origin = init.origin === undefined ? TEST_ORIGIN : init.origin;
  if (origin) headers.set("origin", origin);
  if (init.cookie) headers.set("cookie", init.cookie);
  if (init.body !== undefined) headers.set("content-type", "application/json");
  return new Request(TEST_ORIGIN + path, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : typeof init.body === "string" ? init.body : JSON.stringify(init.body),
  });
}

/** The `name=value` part of a Set-Cookie header, ready to send back. */
export function cookieFrom(res: Response): string {
  const header = res.headers.get("set-cookie");
  if (!header) throw new Error("response has no Set-Cookie");
  return header.split(";")[0];
}
