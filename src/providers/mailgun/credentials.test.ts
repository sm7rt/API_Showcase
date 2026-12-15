import { describe, expect, it } from "vitest";
import { MAILGUN_REGIONS, environmentOf, mailgunCredentialFields, mailgunCredentialsSchema } from "./credentials";

describe("Mailgun credentials", () => {
  it("MG-1.1 asks for a secret API key and a region, US first", () => {
    expect(mailgunCredentialFields.map((f) => [f.name, f.type, f.required])).toEqual([
      ["apiKey", "secret", true],
      ["region", "select", true],
    ]);
    expect(mailgunCredentialFields[1].options?.map((o) => o.value)).toEqual(["us", "eu", "au"]);
  });

  it("MG-1.2 says where the key is and that regions hold different domains", () => {
    expect(mailgunCredentialFields[0].help).toContain("Account Settings → API keys");
    expect(mailgunCredentialFields[1].help).toContain("different domains");
  });

  it("MG-1.4 treats every region as production", () => {
    expect(MAILGUN_REGIONS.every((r) => r.production)).toBe(true);
    expect(environmentOf({ apiKey: "k", region: "eu" }).label).toBe("EU");
  });

  it("MG-1.1 trims the key and refuses an empty key or unknown region", () => {
    expect(mailgunCredentialsSchema.parse({ apiKey: " k1 ", region: "us" })).toEqual({ apiKey: "k1", region: "us" });
    expect(mailgunCredentialsSchema.safeParse({ apiKey: " ", region: "us" }).success).toBe(false);
    expect(mailgunCredentialsSchema.safeParse({ apiKey: "k", region: "mars" }).success).toBe(false);
  });
});
