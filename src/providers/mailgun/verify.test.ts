import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { US_URL, setupMailgunServer } from "./test-server";
import { verify } from "./verify";

const server = setupMailgunServer();
const creds = { apiKey: "key-test-123", region: "us" as const };

function answer(status: number, body: object) {
  let url: URL | undefined;
  server.use(
    http.get(`${US_URL}/v4/domains`, ({ request }) => {
      url = new URL(request.url);
      return HttpResponse.json(body, { status });
    }),
  );
  return async () => ({ result: await verify(creds, new AbortController().signal), url });
}

describe("Mailgun verification", () => {
  it("MG-2.1 MG-2.2 MG-2.5 accepts a 200 and shows no part of the key", async () => {
    const { result, url } = await answer(200, { total_count: 0, items: [] })();
    expect(url?.search).toBe("?limit=1");
    expect(result).toEqual({ ok: true, info: { environment: "us", label: "API key", attributes: {} } });
  });

  it("MG-2.3 rejects a 401 and mentions domain sending keys", async () => {
    const { result } = await answer(401, { message: "Invalid private key" })();
    expect(result).toMatchObject({ ok: false, error: { category: "invalid_credentials" } });
    expect(result.error?.messages[0]).toBe("Mailgun did not accept this API key.");
    expect(result.error?.messages[1]).toContain("Domain sending keys");
  });

  it("MG-2.4 accepts a 403 with a warning", async () => {
    const { result } = await answer(403, { message: "Forbidden" })();
    expect(result).toMatchObject({ ok: true, warning: expect.stringContaining("cannot list domains") });
  });

  it("CORE-2.5 reports other failures as they are", async () => {
    const { result } = await answer(500, { message: "Internal" })();
    expect(result).toMatchObject({ ok: false, error: { category: "upstream", messages: ["Internal"] } });
  });
});
