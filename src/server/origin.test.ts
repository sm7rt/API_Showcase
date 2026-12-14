import { describe, expect, it } from "vitest";
import { passesOriginCheck } from "./origin";

const URL_ = "https://app.example.com/api/session";

function req(method: string, origin?: string) {
  return new Request(URL_, { method, headers: origin ? { origin } : {} });
}

describe("origin check", () => {
  it("CORE-3.6 allows same-origin POST and DELETE", () => {
    expect(passesOriginCheck(req("POST", "https://app.example.com"))).toBe(true);
    expect(passesOriginCheck(req("DELETE", "https://app.example.com"))).toBe(true);
  });

  it("CORE-3.6 rejects cross-origin state-changing requests", () => {
    expect(passesOriginCheck(req("POST", "https://evil.example"))).toBe(false);
    expect(passesOriginCheck(req("DELETE", "http://app.example.com"))).toBe(false);
    expect(passesOriginCheck(req("POST", "https://app.example.com:8443"))).toBe(false);
  });

  it("CORE-3.6 rejects state-changing requests with no Origin or an opaque one", () => {
    expect(passesOriginCheck(req("POST"))).toBe(false);
    expect(passesOriginCheck(req("PUT", "null"))).toBe(false);
  });

  it("allows GET without an Origin", () => {
    expect(passesOriginCheck(req("GET"))).toBe(true);
  });
});
