import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { basicAuth, send } from "./client";
import { BASE_URLS, type MailgunRegion } from "./credentials";
import { US_URL, setupMailgunServer } from "./test-server";

const server = setupMailgunServer();
const signal = new AbortController().signal;
const creds = { apiKey: "key-test-123", region: "us" as const };

describe("Mailgun client", () => {
  it.each(Object.entries(BASE_URLS))("MG-1.3 MG-1.5 calls the %s host with Basic auth", async (region, base) => {
    let auth: string | null = null;
    server.use(
      http.get(`${base}/v4/domains`, ({ request }) => {
        auth = request.headers.get("authorization");
        return HttpResponse.json({ items: [] });
      }),
    );
    const res = await send({ method: "GET", path: "/v4/domains", query: {} }, { ...creds, region: region as MailgunRegion }, signal);
    expect(res).toMatchObject({ status: 200, body: { items: [] } });
    expect(Buffer.from(auth!.replace("Basic ", ""), "base64").toString()).toBe("api:key-test-123");
    expect(auth).toBe(`Basic ${basicAuth(creds)}`);
  });

  it("sends query values, repeated keys and encoded paths", async () => {
    let url: URL | undefined;
    server.use(
      http.get(`${US_URL}/v3/lists/:address`, ({ request }) => {
        url = new URL(request.url);
        return HttpResponse.json({});
      }),
    );
    await send({ method: "GET", path: "/v3/lists/dev%2Fx%40a.com", query: { limit: "5", pool: ["a", "b"] } }, creds, signal);
    expect(url?.pathname).toBe("/v3/lists/dev%2Fx%40a.com");
    expect(url?.search).toBe("?limit=5&pool=a&pool=b");
  });

  it("MG-3.2 sends a query body as JSON", async () => {
    let sent: unknown;
    server.use(
      http.post(`${US_URL}/v1/analytics/logs`, async ({ request }) => {
        sent = [request.headers.get("content-type"), await request.json()];
        return HttpResponse.json({});
      }),
    );
    await send({ method: "POST", path: "/v1/analytics/logs", query: {}, body: { duration: "1d" } }, creds, signal);
    expect(sent).toEqual(["application/json", { duration: "1d" }]);
  });

  it("returns a null body for a response that isn't JSON", async () => {
    server.use(http.get(`${US_URL}/nope`, () => HttpResponse.text("404 page not found", { status: 404 })));
    expect(await send({ method: "GET", path: "/nope", query: {} }, creds, signal)).toMatchObject({ status: 404, body: null });
  });

  it("MG-1.5 does not follow redirects, so the key stays on Mailgun's host", async () => {
    server.use(http.get(`${US_URL}/v4/domains`, () => HttpResponse.redirect("https://elsewhere.example/")));
    await expect(send({ method: "GET", path: "/v4/domains", query: {} }, creds, signal)).rejects.toThrow(TypeError);
  });
});
