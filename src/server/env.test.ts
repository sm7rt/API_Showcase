import { describe, expect, it } from "vitest";
import { EnvError, parseEnv } from "./env";

const VALID = "x".repeat(32);

describe("parseEnv", () => {
  it("NFR-6 accepts a SESSION_SECRET of at least 32 characters", () => {
    expect(parseEnv({ SESSION_SECRET: VALID })).toEqual({ SESSION_SECRET: VALID });
  });

  it("NFR-6 rejects a missing SESSION_SECRET", () => {
    expect(() => parseEnv({})).toThrow(EnvError);
    expect(() => parseEnv({})).toThrow(/SESSION_SECRET is required/);
  });

  it("NFR-6 rejects a SESSION_SECRET shorter than 32 characters", () => {
    expect(() => parseEnv({ SESSION_SECRET: "short" })).toThrow(/at least 32 characters/);
  });

  it("CORE-3.1 does not put the secret value in the error message", () => {
    const secret = "too-short-but-still-secret";
    try {
      parseEnv({ SESSION_SECRET: secret });
      expect.unreachable();
    } catch (error) {
      expect((error as Error).message).not.toContain(secret);
    }
  });

  it("ignores unrelated variables", () => {
    expect(parseEnv({ SESSION_SECRET: VALID, OTHER: "1" })).toEqual({ SESSION_SECRET: VALID });
  });
});
