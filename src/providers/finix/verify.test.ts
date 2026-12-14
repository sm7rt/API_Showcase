import { http, HttpResponse, type JsonBodyType } from "msw";
import { describe, expect, it } from "vitest";
import type { FinixCredentials } from "./credentials";
import error401 from "./fixtures/error-401.json";
import error403 from "./fixtures/error-403.json";
import identitiesList from "./fixtures/identities-list.json";
import { SANDBOX_URL, setupFinixServer } from "./test-server";
import { verify } from "./verify";

const server = setupFinixServer();
const CREDS: FinixCredentials = { username: "US6RE3TRcse4wjkgDCkaLckN", password: "pw", environment: "sandbox" };
const signal = () => new AbortController().signal;

function identities(status: number, body: JsonBodyType, headers: Record<string, string> = {}) {
  server.use(
    http.get(`${SANDBOX_URL}/identities`, ({ request }) => {
      expect(new URL(request.url).searchParams.get("limit")).toBe("1");
      return HttpResponse.json(body, { status, headers });
    }),
  );
}

describe("Finix verify", () => {
  it("FINIX-2.1 FINIX-2.2 accepts on 200 and records the role and masked username", async () => {
    identities(200, identitiesList, { "finix-apiuser-role": "ROLE_PARTNER" });
    expect(await verify(CREDS, signal())).toEqual({
      ok: true,
      info: { environment: "sandbox", label: "US6R…ckN", attributes: { role: "ROLE_PARTNER" } },
    });
  });

  it("FINIX-2.3 rejects on 401 with the environment named", async () => {
    identities(401, error401);
    expect(await verify(CREDS, signal())).toMatchObject({
      ok: false,
      error: { category: "invalid_credentials", messages: ["Invalid username or password for Sandbox."] },
    });
  });

  it("FINIX-2.3 adds the separate-keys hint for Live", async () => {
    server.use(http.get("https://finix.live-payments-api.com/identities", () => HttpResponse.json(error401, { status: 401 })));
    const result = await verify({ ...CREDS, environment: "live" }, signal());
    expect(result.error?.messages).toEqual(["Invalid username or password for Live.", "Sandbox and Live keys are separate."]);
  });

  it("FINIX-2.4 accepts on 403 with a warning", async () => {
    identities(403, error403, { "finix-apiuser-role": "ROLE_MERCHANT" });
    expect(await verify(CREDS, signal())).toEqual({
      ok: true,
      info: { environment: "sandbox", label: "US6R…ckN", attributes: { role: "ROLE_MERCHANT" } },
      warning: "These keys are valid but cannot list identities; some actions may fail.",
    });
  });

  it("reports other failures through the Finix error mapping", async () => {
    identities(503, null);
    expect(await verify(CREDS, signal())).toMatchObject({ ok: false, error: { category: "upstream" } });
  });

  it("lets network errors propagate for the core to map", async () => {
    server.use(http.get(`${SANDBOX_URL}/identities`, () => HttpResponse.error()));
    await expect(verify(CREDS, signal())).rejects.toThrow(TypeError);
  });
});
