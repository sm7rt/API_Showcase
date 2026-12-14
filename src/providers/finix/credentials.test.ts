import { describe, expect, it } from "vitest";
import { BASE_URLS, environmentOf, finixCredentialFields, finixCredentialsSchema, maskUsername } from "./credentials";

describe("Finix credentials", () => {
  it("FINIX-1.1 asks for username, password (secret) and environment (default Sandbox first)", () => {
    expect(finixCredentialFields.map((f) => [f.name, f.type])).toEqual([
      ["username", "text"],
      ["password", "secret"],
      ["environment", "select"],
    ]);
    expect(finixCredentialFields[2].options?.[0]).toEqual({ value: "sandbox", label: "Sandbox" });
  });

  it("FINIX-1.2 tells the user where to find the keys", () => {
    expect(finixCredentialFields[0].help).toContain("Developers → API Keys");
    expect(finixCredentialFields[1].help).toContain("only once");
  });

  it("FINIX-1.1 validates the fields and trims the username", () => {
    expect(finixCredentialsSchema.parse({ username: " US1 ", password: "p", environment: "sandbox" })).toEqual({
      username: "US1",
      password: "p",
      environment: "sandbox",
    });
    expect(finixCredentialsSchema.safeParse({ username: "", password: "", environment: "staging" }).success).toBe(false);
  });

  it("FINIX-1.3 maps environments to base URLs; Live is production", () => {
    expect(BASE_URLS).toEqual({
      sandbox: "https://finix.sandbox-payments-api.com",
      live: "https://finix.live-payments-api.com",
    });
    expect(environmentOf({ username: "u", password: "p", environment: "live" })).toMatchObject({ production: true });
    expect(environmentOf({ username: "u", password: "p", environment: "sandbox" })).toMatchObject({ production: false });
  });

  it("FINIX-2.5 masks the username to its first 4 and last 3 characters", () => {
    expect(maskUsername("US6RE3TRcse4wjkgDCkaLckN")).toBe("US6R…ckN");
    expect(maskUsername("US12345")).toBe("US…");
  });
});
