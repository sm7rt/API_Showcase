/**
 * FINIX-6.2: opt-in smoke test against the real Finix Sandbox. Never Live.
 *
 *   FINIX_SANDBOX_USERNAME=... FINIX_SANDBOX_PASSWORD=... npm run test:smoke
 *
 * Runs every list action that needs no ID or required filter (limit 1), so it
 * stays read-only. A 403 counts as a pass: some keys' roles cannot read some
 * resources (FINIX-3.6, FINIX-5.3). Lists that need linked_to (disbursement
 * rules, current usages, gateway integrations) are skipped.
 *
 * The write flow (task F3.6) is opt-in on top, and moves $1.00 of test money:
 *
 *   FINIX_SANDBOX_WRITES=1 FINIX_SANDBOX_MERCHANT=MU… FINIX_SANDBOX_SOURCE=PI… npm run test:smoke
 *
 * SOURCE is a card payment instrument the merchant can charge. With the public
 * Sandbox keys from the Finix docs, the docs' own example pair works:
 * MERCHANT=MUfUoWEk3MBJ9m5cCnggfKMf, SOURCE=PIjkxmtZreJ3TTGE3BciARnf. Many other
 * Sandbox merchants refuse with 422 (not in the USA for USD, or no payout plan).
 */
import { describe, expect, it } from "vitest";
import { buildRequest } from "@/core/build-request";
import type { ActionInput } from "@/core/provider";
import { finix } from "@/providers/finix";
import type { FinixCredentials } from "@/providers/finix/credentials";

const username = process.env.FINIX_SANDBOX_USERNAME;
const password = process.env.FINIX_SANDBOX_PASSWORD;
const enabled = !!username && !!password;

// Hard-coded: this suite can only ever talk to the Sandbox.
const creds: FinixCredentials = { username: username ?? "", password: password ?? "", environment: "sandbox" };
const signal = () => AbortSignal.timeout(30_000);

const merchant = process.env.FINIX_SANDBOX_MERCHANT;
const source = process.env.FINIX_SANDBOX_SOURCE;
const writesEnabled = enabled && process.env.FINIX_SANDBOX_WRITES === "1" && !!merchant && !!source;

/** Validates like the execute route, then sends. */
async function run(actionId: string, input: ActionInput) {
  const action = finix.actions.find((a) => a.id === actionId)!;
  const valid: ActionInput = {
    path: action.params.path?.parse(input.path ?? {}) as Record<string, unknown> | undefined,
    body: action.params.body?.parse(input.body),
  };
  const res = await finix.send(buildRequest(action, valid), creds, signal());
  return res as typeof res & { body: Record<string, unknown> };
}

const listActions = finix.actions.filter(
  (a) => a.result?.listPath && !a.params.path && a.params.query?.safeParse({ limit: 1 }).success !== false,
);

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

describe.skipIf(!writesEnabled)("Finix Sandbox write flow (task F3.6)", () => {
  it("only targets the Sandbox", () => {
    expect(finix.environmentOf(creds).production).toBe(false);
  });

  it("FINIX-3.2 authorizes, captures and refunds $1.00", async () => {
    const auth = await run("authorizations.create", {
      body: { merchant, source, amount: 100, idempotency_id: crypto.randomUUID(), tags: { smoke: "api-showcase" } },
    });
    expect(auth.status, JSON.stringify(auth.body)).toBe(201);
    expect(auth.body).toMatchObject({ amount: 100, state: "SUCCEEDED", is_void: false });

    const capture = await run("authorizations.capture", {
      path: { authorization_id: auth.body.id },
      body: { capture_amount: 100 },
    });
    expect(capture.status, JSON.stringify(capture.body)).toBe(200);
    expect(capture.body.transfer, "capture creates a transfer").toEqual(expect.any(String));

    const refund = await run("transfers.refund", {
      path: { transfer_id: capture.body.transfer },
      body: { refund_amount: 100 },
    });
    expect(refund.status, JSON.stringify(refund.body)).toBe(201);
    expect(refund.body).toMatchObject({ type: "REVERSAL", amount: 100 });
  });
});
