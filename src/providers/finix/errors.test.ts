import { describe, expect, it } from "vitest";
import type { SessionInfo } from "@/core/provider";
import { categoryFor, normalizeError } from "./errors";
import error401 from "./fixtures/error-401.json";
import error403 from "./fixtures/error-403.json";
import error404 from "./fixtures/error-404.json";
import error422 from "./fixtures/error-422.json";

const PARTNER: SessionInfo = { environment: "sandbox", label: "US6R…ckN", attributes: { role: "ROLE_PARTNER" } };
const NO_ROLE: SessionInfo = { ...PARTNER, attributes: {} };
const res = (status: number, body: unknown) => ({ status, headers: {}, body });

describe("Finix errors", () => {
  it.each([
    [400, "validation"],
    [401, "invalid_credentials"],
    [402, "upstream"],
    [403, "forbidden"],
    [404, "not_found"],
    [406, "validation"],
    [409, "conflict"],
    [422, "validation"],
    [429, "rate_limited"],
    [500, "upstream"],
    [503, "upstream"],
    [418, "unknown"],
  ])("FINIX-5.2 maps %i to %s", (status, category) => {
    expect(categoryFor(status)).toBe(category);
  });

  it("FINIX-5.1 shows each message with its code and logref (real 404)", () => {
    expect(normalizeError(res(404, error404), PARTNER)).toEqual({
      category: "not_found",
      messages: ["TRdoesnotexist was not found (NOT_FOUND, logref e44cd5e0abff3a16)"],
      raw: error404,
    });
  });

  it("FINIX-5.1 handles a real 422 and 401", () => {
    expect(normalizeError(res(422, error422), PARTNER).messages[0]).toMatch(/^limit param must be between 0 and 100 \(BAD_REQUEST/);
    expect(normalizeError(res(401, error401), PARTNER)).toMatchObject({ category: "invalid_credentials" });
  });

  it("FINIX-5.3 explains a 403 and names the key's role", () => {
    const error = normalizeError(res(403, error403), PARTNER);
    expect(error.category).toBe("forbidden");
    expect(error.messages[0]).toBe(
      "Access denied: your API key (role ROLE_PARTNER) is not allowed to perform this action.",
    );
    expect(error.messages[1]).toMatch(/^Access is denied \(UNKNOWN, logref /);
  });

  it("FINIX-5.3 leaves the role out when it is unknown", () => {
    expect(normalizeError(res(403, error403), NO_ROLE).messages[0]).toBe(
      "Access denied: your API key is not allowed to perform this action.",
    );
  });

  it("FINIX-5.2 adds a plain-language lead for 402", () => {
    expect(normalizeError(res(402, null), PARTNER).messages).toEqual(["The card processor declined or failed the request."]);
  });

  it("falls back to the HTTP status when there are no Finix messages", () => {
    expect(normalizeError(res(500, "<html>"), PARTNER).messages).toEqual(["Finix returned HTTP 500."]);
    expect(normalizeError(res(500, { _embedded: { errors: [{ nope: 1 }] } }), PARTNER).messages).toEqual([
      "Finix returned HTTP 500.",
    ]);
  });
});
