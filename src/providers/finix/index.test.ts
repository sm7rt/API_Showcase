import { describe, expect, it } from "vitest";
import { checkProvider } from "@/core/registry-check";
import { getProvider, providers } from "@/providers";
import { basicAuth } from "./client";
import { finix } from ".";

describe("Finix provider", () => {
  it("CORE-7.3 is registered", () => {
    expect(getProvider("finix")).toBe(finix);
    expect(providers.map((p) => p.id)).toContain("finix");
  });

  it("CORE-7.4 passes the registry checks", () => {
    expect(checkProvider(finix)).toEqual([]);
  });

  it("CORE-3.4 redacts the password and the Basic auth value", () => {
    const creds = { username: "US1", password: "pw-secret", environment: "sandbox" as const };
    expect(finix.secretsOf(creds)).toEqual(["pw-secret", basicAuth(creds)]);
  });
});
