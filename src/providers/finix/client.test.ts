import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { FINIX_VERSION, basicAuth, fileName, send } from "./client";
import type { FinixCredentials } from "./credentials";
import transfersList from "./fixtures/transfers-list.json";
import { setupFinixServer } from "./test-server";

const server = setupFinixServer();

const SANDBOX: FinixCredentials = { username: "USabc", password: "pw:1", environment: "sandbox" };
const signal = () => new AbortController().signal;

describe("Finix client", () => {
  it("FINIX-1.4 sends Basic auth, Finix-Version and JSON headers", async () => {
    let seen: Request | undefined;
    server.use(
      http.get("https://finix.sandbox-payments-api.com/transfers", ({ request }) => {
        seen = request;
        return HttpResponse.json(transfersList);
      }),
    );
    await send({ method: "GET", path: "/transfers", query: {} }, SANDBOX, signal());
    expect(seen?.headers.get("authorization")).toBe(`Basic ${Buffer.from("USabc:pw:1").toString("base64")}`);
    expect(seen?.headers.get("finix-version")).toBe(FINIX_VERSION);
    expect(FINIX_VERSION).toBe("2022-02-01");
    expect(seen?.headers.get("accept")).toBe("*/*");
    expect(seen?.headers.get("content-type")).toBe("application/json");
  });

  it("FINIX-1.3 calls the Live base URL for Live credentials", async () => {
    let hit = false;
    server.use(
      http.get("https://finix.live-payments-api.com/merchants", () => {
        hit = true;
        return HttpResponse.json({});
      }),
    );
    await send({ method: "GET", path: "/merchants", query: {} }, { ...SANDBOX, environment: "live" }, signal());
    expect(hit).toBe(true);
  });

  it("serializes the query, repeating array keys", async () => {
    let url: URL | undefined;
    server.use(
      http.get("https://finix.sandbox-payments-api.com/transfers", ({ request }) => {
        url = new URL(request.url);
        return HttpResponse.json({});
      }),
    );
    await send({ method: "GET", path: "/transfers", query: { limit: "2", type: ["DEBIT", "CREDIT"] } }, SANDBOX, signal());
    expect(url?.searchParams.get("limit")).toBe("2");
    expect(url?.searchParams.getAll("type")).toEqual(["DEBIT", "CREDIT"]);
  });

  it("sends a JSON body", async () => {
    let body: unknown;
    server.use(
      http.put("https://finix.sandbox-payments-api.com/authorizations/AU1", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ id: "AU1" });
      }),
    );
    await send({ method: "PUT", path: "/authorizations/AU1", query: {}, body: { void_me: true } }, SANDBOX, signal());
    expect(body).toEqual({ void_me: true });
  });

  it("FINIX-4.3 FINIX-4.5 returns status, headers, request ID and parses vendor JSON", async () => {
    server.use(
      http.get(
        "https://finix.sandbox-payments-api.com/transfers",
        () =>
          new HttpResponse(JSON.stringify(transfersList), {
            headers: {
              "content-type": "application/vnd.finix.1.0.0+json",
              "x-request-id": "req-123",
              "finix-apiuser-role": "ROLE_PARTNER",
            },
          }),
      ),
    );
    const res = await send({ method: "GET", path: "/transfers", query: {} }, SANDBOX, signal());
    expect(res.status).toBe(200);
    expect(res.requestId).toBe("req-123");
    expect(res.headers["finix-apiuser-role"]).toBe("ROLE_PARTNER");
    expect(res.body).toEqual(transfersList);
  });

  it("FINIX-4.3 keeps one request ID when Finix repeats the header", async () => {
    server.use(
      http.get(`https://finix.sandbox-payments-api.com/t`, () => {
        const headers = new Headers();
        headers.append("x-request-id", "req-1");
        headers.append("x-request-id", "req-1");
        return HttpResponse.json({}, { headers });
      }),
    );
    expect((await send({ method: "GET", path: "/t", query: {} }, SANDBOX, signal())).requestId).toBe("req-1");
  });

  it("returns null for an empty or non-JSON body", async () => {
    server.use(
      http.get("https://finix.sandbox-payments-api.com/a", () => new HttpResponse(null, { status: 204 })),
      http.get("https://finix.sandbox-payments-api.com/b", () => new HttpResponse("<html>", { status: 502 })),
    );
    expect((await send({ method: "GET", path: "/a", query: {} }, SANDBOX, signal())).body).toBeNull();
    const bad = await send({ method: "GET", path: "/b", query: {} }, SANDBOX, signal());
    expect(bad).toMatchObject({ status: 502, body: null });
  });

  it("throws on a network error", async () => {
    server.use(http.get("https://finix.sandbox-payments-api.com/x", () => HttpResponse.error()));
    await expect(send({ method: "GET", path: "/x", query: {} }, SANDBOX, signal())).rejects.toThrow(TypeError);
  });

  it("encodes credentials as UTF-8 Base64", () => {
    expect(basicAuth({ username: "US1", password: "é" })).toBe(Buffer.from("US1:é").toString("base64"));
  });
});

describe("Finix client: files (FINIX-7.6)", () => {
  const URL_ = "https://finix.sandbox-payments-api.com/files/FILE_1/upload";

  it("CORE-5.9 sends a multipart body with the file as a file part", async () => {
    let contentType: string | null = null;
    let parts: { name: string; type: string; text: string } | undefined;
    let note: FormDataEntryValue | null = null;
    server.use(
      http.post(URL_, async ({ request }) => {
        contentType = request.headers.get("content-type");
        const form = await request.formData();
        const file = form.get("file") as File;
        parts = { name: file.name, type: file.type, text: await file.text() };
        note = form.get("note");
        return HttpResponse.json({ id: "FILE_1", status: "UPLOADED" });
      }),
    );
    const res = await send(
      {
        method: "POST",
        path: "/files/FILE_1/upload",
        query: {},
        encoding: "multipart",
        body: { file: { name: "id.png", type: "image/png", size: 3, data: "YWJj" }, note: "front" },
      },
      SANDBOX,
      signal(),
    );
    expect(contentType).toMatch(/^multipart\/form-data; boundary=/);
    expect(parts).toEqual({ name: "id.png", type: "image/png", text: "abc" });
    expect(note).toBe("front");
    expect(res.body).toEqual({ id: "FILE_1", status: "UPLOADED" });
  });

  it("CORE-6.8 returns a binary response as a file with its name, type and size", async () => {
    server.use(
      http.get("https://finix.sandbox-payments-api.com/files/FILE_1/download", () =>
        new HttpResponse(new Uint8Array([1, 2, 3]), {
          headers: { "content-type": "application/pdf", "content-disposition": 'attachment; filename="statement.pdf"' },
        }),
      ),
    );
    const res = await send({ method: "GET", path: "/files/FILE_1/download", query: {} }, SANDBOX, signal());
    expect(res.body).toBeNull();
    expect(res.file).toEqual({ name: "statement.pdf", type: "application/pdf", size: 3, data: "AQID" });
  });

  it("FINIX-7.6 names an untyped download from its contents, as the Sandbox serves files", async () => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
    server.use(
      http.get("https://finix.sandbox-payments-api.com/files/FILE_3/download", () =>
        new HttpResponse(pdf, { headers: { "content-type": "application/octet-stream", "content-disposition": "inline;" } }),
      ),
      http.get("https://finix.sandbox-payments-api.com/files/FILE_4/download", () =>
        new HttpResponse(new Uint8Array([1, 2]), { headers: { "content-type": "application/octet-stream" } }),
      ),
    );
    const res = await send({ method: "GET", path: "/files/FILE_3/download", query: {} }, SANDBOX, signal());
    expect(res.file).toMatchObject({ name: "download.pdf", type: "application/pdf", size: 5 });
    const unknown = await send({ method: "GET", path: "/files/FILE_4/download", query: {} }, SANDBOX, signal());
    expect(unknown.file).toMatchObject({ name: "download", type: "application/octet-stream" });
  });

  it("FINIX-4.5 still parses Finix's vendor JSON type, and an error body, as JSON", async () => {
    server.use(
      http.get("https://finix.sandbox-payments-api.com/files/FILE_2/download", () =>
        HttpResponse.text(JSON.stringify({ _embedded: { errors: [{ code: "NOT_FOUND" }] } }), {
          status: 404,
          headers: { "content-type": "application/vnd.finix.1.0.0+json" },
        }),
      ),
    );
    const res = await send({ method: "GET", path: "/files/FILE_2/download", query: {} }, SANDBOX, signal());
    expect(res.file).toBeUndefined();
    expect(res.body).toEqual({ _embedded: { errors: [{ code: "NOT_FOUND" }] } });
  });

  it("reads file names from Content-Disposition", () => {
    expect(fileName('attachment; filename="a b.pdf"')).toBe("a b.pdf");
    expect(fileName("attachment; filename*=UTF-8''r%C3%A9sum%C3%A9.pdf")).toBe("résumé.pdf");
    expect(fileName(null)).toBe("download");
  });
});

