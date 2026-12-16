/** Failures with a 2xx status, GraphQL masking, and redaction of tokens fetched during a call. */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { CHECK_FIRST, TimeoutError } from "@/core/errors";
import type { ActionDef, Provider, RawResponse } from "@/core/provider";
import { FAKE_GOOD_CREDENTIALS, createFakeProvider } from "@/core/testing/fake-provider";
import { apiRequest, cookieFrom, testDeps } from "../testing";
import { executeAction } from "./execute";
import { startSession } from "./session";

const action: ActionDef = {
  id: "pay",
  name: "Pay",
  description: "Pay.",
  category: "Things",
  kind: "write",
  method: "POST",
  path: "/graphql.json",
  graphql: "mutation pay($card: String!) { pay(card: $card) { ok } }",
  params: { body: z.object({ card: z.string() }) },
  sensitive: ["card"],
};

async function run(overrides: Partial<Provider>, respond: () => RawResponse, kind: ActionDef["kind"] = "write") {
  const provider = { ...createFakeProvider({ actions: [{ ...action, kind }], respond }), ...overrides } as Provider;
  const t = testDeps({ providers: [provider] });
  const connected = await startSession(
    apiRequest("/api/session", { method: "POST", body: { providerId: "fake", credentials: FAKE_GOOD_CREDENTIALS } }),
    t.deps,
  );
  const body = { params: { body: { card: "4111111111114242" } } };
  const request = apiRequest("/api/providers/fake/actions/pay/execute", { method: "POST", body, cookie: cookieFrom(connected) });
  return (await executeAction(request, t.deps, "fake", "pay")).json();
}

const ok = (body: unknown): RawResponse => ({ status: 200, headers: {}, body });

describe("execute pipeline for GraphQL", () => {
  it("CORE-6.9 shows a 2xx response the provider marks as failed, with its real status", async () => {
    const isFailure: Provider["isFailure"] = (res) => "errors" in (res.body as object);
    const failed = await run({ isFailure }, () => ok({ errors: ["no"] }));
    expect(failed).toMatchObject({ ok: false, status: 200, error: { raw: { errors: ["no"] } } });
    expect(failed).not.toHaveProperty("data");
    expect(await run({ isFailure }, () => ok({ data: 1 }))).toMatchObject({ ok: true, data: { data: 1 } });
  });

  it("CORE-5.15 says to check before repeating a change whose outcome is unclear", async () => {
    const timeout = () => {
      throw new TimeoutError(60_000);
    };
    const offline = () => {
      throw new TypeError("fetch failed");
    };
    const normalizeError: Provider["normalizeError"] = (res) => ({ category: res.status >= 500 ? "upstream" : "validation", messages: ["m"] });
    const status = (code: number) => () => ({ ...ok({}), status: code });
    for (const kind of ["write", "destructive"] as const) {
      for (const unclear of [timeout, offline, status(503)]) {
        expect((await run({ normalizeError }, unclear, kind)).error.messages.at(-1)).toBe(CHECK_FIRST);
      }
      expect((await run({ normalizeError }, status(422), kind)).error.messages).toEqual(["m"]);
    }
    for (const read of [timeout, offline, status(503)]) {
      expect((await run({ normalizeError }, read, "read")).error.messages).not.toContain(CHECK_FIRST);
    }
  });

  it("CORE-3.7 masks sensitive variables in the returned request", async () => {
    const result = await run({}, () => ok({}));
    expect(result.request.body).toEqual({ query: action.graphql, variables: { card: "••••4242" } });
  });

  it("CORE-3.4 redacts a token the provider fetched during the call", async () => {
    let token = "";
    const secretsOf = () => [token];
    const leak = await run({ secretsOf }, () => {
      token = "fresh-token-1";
      return ok({ echo: "fresh-token-1" });
    });
    expect(JSON.stringify(leak)).not.toContain("fresh-token-1");
    expect(leak.data).toEqual({ echo: "••••" });
  });

  it("CORE-3.4 redacts a token fetched while connecting", async () => {
    let token = "";
    const provider = {
      ...createFakeProvider(),
      secretsOf: () => [token],
      verify: async () => {
        token = "fresh-token-2";
        return { ok: false, error: { category: "unknown", messages: ["bad fresh-token-2"] } };
      },
    } as Provider;
    const t = testDeps({ providers: [provider] });
    const res = await startSession(
      apiRequest("/api/session", { method: "POST", body: { providerId: "fake", credentials: FAKE_GOOD_CREDENTIALS } }),
      t.deps,
    );
    expect(await res.text()).not.toContain("fresh-token-2");
  });
});
