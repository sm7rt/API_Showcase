import { describe, expect, it } from "vitest";
import { createFakeProvider } from "@/core/testing/fake-provider";
import { listProviders } from "./providers";

describe("GET /api/providers", () => {
  it("CORE-1.1 CORE-1.3 lists every registered provider with its form and environments", async () => {
    const res = listProviders({ providers: [createFakeProvider(), { ...createFakeProvider(), id: "later", available: false }] });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.providers.map((p: { id: string }) => p.id)).toEqual(["fake", "later"]);
    expect(body.providers[0]).toEqual({
      id: "fake",
      name: "Fake",
      description: "A provider for tests.",
      logo: "/providers/fake.svg",
      available: true,
      credentialFields: expect.any(Array),
      environments: expect.any(Array),
    });
  });

  it("CORE-1.4 includes unavailable providers, marked as such", async () => {
    const res = listProviders({ providers: [{ ...createFakeProvider(), available: false }] });
    expect((await res.json()).providers[0].available).toBe(false);
  });

  it("does not expose actions or functions", async () => {
    const body = await listProviders({ providers: [createFakeProvider()] }).json();
    expect(body.providers[0]).not.toHaveProperty("actions");
    expect(body.providers[0]).not.toHaveProperty("credentialsSchema");
  });
});
