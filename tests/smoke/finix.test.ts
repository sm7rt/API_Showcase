/**
 * FINIX-6.2: opt-in smoke test against the real Finix Sandbox. Never Live.
 *
 *   FINIX_SANDBOX_USERNAME=... FINIX_SANDBOX_PASSWORD=... npm run test:smoke
 *
 * Runs every Phase A list action that needs no ID (limit 1). A 403 counts as a
 * pass: some keys' roles cannot read some resources (FINIX-3.6, FINIX-5.3).
 */
import { describe, expect, it } from "vitest";
import { buildRequest } from "@/core/build-request";
import { finix } from "@/providers/finix";
import type { FinixCredentials } from "@/providers/finix/credentials";

const username = process.env.FINIX_SANDBOX_USERNAME;
const password = process.env.FINIX_SANDBOX_PASSWORD;
const enabled = !!username && !!password;

// Hard-coded: this suite can only ever talk to the Sandbox.
const creds: FinixCredentials = { username: username ?? "", password: password ?? "", environment: "sandbox" };
const signal = () => AbortSignal.timeout(30_000);

const listActions = finix.actions.filter((a) => a.result?.listPath && !a.params.path);

describe.skipIf(!enabled)("Finix Sandbox smoke test", () => {
  it("only targets the Sandbox", () => {
    expect(finix.environmentOf(creds).production).toBe(false);
  });

  it("FINIX-2.1 verifies the credentials", async () => {
    const result = await finix.verify(creds, signal());
    expect(result.ok, JSON.stringify(result.error)).toBe(true);
  });

  it.each(listActions.map((a) => [a.id, a] as const))("FINIX-6.2 %s responds", async (_, action) => {
    const query = action.params.query?.parse({ limit: 1 }) as Record<string, unknown>;
    const res = await finix.send(buildRequest(action, { query }), creds, signal());
    expect([200, 403], `${action.id} returned ${res.status}`).toContain(res.status);
    if (res.status === 200) {
      const listKey = action.result!.listPath!.split(".")[1];
      const embedded = (res.body as { _embedded?: Record<string, unknown> })._embedded;
      // An empty page has no _embedded at all.
      if (embedded) expect(Array.isArray(embedded[listKey]), `${action.id} list key`).toBe(true);
    }
  });
});
