import { describe, expect, it } from "vitest";
import { REDACTED, createRedactor, maskPaths, redact } from "./redact";

const PASSWORD = "s3cr3t-p@ss/word";
const BASIC = Buffer.from(`US123:${PASSWORD}`).toString("base64");
const SECRETS = [PASSWORD, BASIC];

describe("redact", () => {
  it("CORE-3.4 replaces a secret inside a string", () => {
    expect(redact(`bad password ${PASSWORD}!`, SECRETS)).toBe(`bad password ${REDACTED}!`);
  });

  it("CORE-3.4 redacts the Base64 user:pass form supplied by the provider", () => {
    expect(redact(`Authorization: Basic ${BASIC}`, SECRETS)).toBe(`Authorization: Basic ${REDACTED}`);
  });

  it("CORE-3.4 redacts the URL-encoded form of a secret", () => {
    expect(redact(`?p=${encodeURIComponent(PASSWORD)}`, SECRETS)).toBe(`?p=${REDACTED}`);
  });

  it("CORE-3.4 redacts every occurrence", () => {
    expect(redact(`${PASSWORD}${PASSWORD} ${PASSWORD}`, SECRETS)).toBe(`${REDACTED}${REDACTED} ${REDACTED}`);
  });

  it("CORE-3.4 walks nested objects and arrays, keys included", () => {
    const body = {
      _embedded: { errors: [{ message: `Invalid ${PASSWORD}`, code: "UNKNOWN" }] },
      [PASSWORD]: 1,
      count: 2,
      ok: true,
      none: null,
    };
    expect(redact(body, SECRETS)).toEqual({
      _embedded: { errors: [{ message: `Invalid ${REDACTED}`, code: "UNKNOWN" }] },
      [REDACTED]: 1,
      count: 2,
      ok: true,
      none: null,
    });
  });

  it("does not modify the input", () => {
    const body = { message: PASSWORD, list: [PASSWORD] };
    redact(body, SECRETS);
    expect(body).toEqual({ message: PASSWORD, list: [PASSWORD] });
  });

  it("CORE-3.4 turns errors into { name, message } with secrets removed", () => {
    expect(redact({ cause: new TypeError(`fetch ${PASSWORD}`) }, SECRETS)).toEqual({
      cause: { name: "TypeError", message: `fetch ${REDACTED}` },
    });
  });

  it("CORE-3.4 stringifies and redacts other class instances", () => {
    const url = new URL(`https://x.test/?p=${encodeURIComponent(PASSWORD)}`);
    expect(redact({ url }, SECRETS)).toEqual({ url: `https://x.test/?p=${REDACTED}` });
  });

  it("handles cycles", () => {
    const node: Record<string, unknown> = { message: PASSWORD };
    node.self = node;
    const out = redact(node, SECRETS) as Record<string, unknown>;
    expect(out.message).toBe(REDACTED);
    expect(out.self).toBe(out);
  });

  it("replaces a longer secret whole when it contains a shorter one", () => {
    expect(redact("abcdef", ["abc", "abcdef"])).toBe(REDACTED);
  });

  it("ignores empty secrets and leaves other values alone", () => {
    expect(redact({ a: "text", n: 1 }, ["", ""])).toEqual({ a: "text", n: 1 });
    expect(createRedactor([])("text")).toBe("text");
  });
});

describe("maskPaths", () => {
  it("CORE-3.7 keeps only the last 4 characters of sensitive values, at any depth", () => {
    const body = { number: "4111111111111111", security_code: "123", card: { cvv: 987 }, name: "Ada" };
    expect(maskPaths(body, ["number", "security_code", "card.cvv", "missing", "card.missing.x"])).toEqual({
      number: "••••1111",
      security_code: "••••",
      card: { cvv: "••••" },
      name: "Ada",
    });
    expect(body.number).toBe("4111111111111111");
  });

  it("leaves non-objects and empty path lists alone", () => {
    expect(maskPaths("text", ["a"])).toBe("text");
    expect(maskPaths({ a: 1 }, undefined)).toEqual({ a: 1 });
  });
});

