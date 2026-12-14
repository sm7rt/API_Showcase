import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import type { ActionDef, Credentials, Provider } from "./provider";

type FinixLike = { username: string; password: string; environment: "sandbox" | "live" };

describe("provider types", () => {
  it("CORE-7.1 lets a provider with narrower credentials sit in a Provider[] registry", () => {
    expectTypeOf<Provider<FinixLike>>().toExtend<Provider<Credentials>>();
  });

  it("CORE-7.2 declares actions as plain data", () => {
    const action = {
      id: "transfers.get",
      name: "Get a transfer",
      description: "Fetch one transfer by ID.",
      category: "Transfers",
      kind: "read",
      method: "GET",
      path: "/transfers/{transfer_id}",
      params: { path: z.object({ transfer_id: z.string() }) },
    } satisfies ActionDef;
    expect(action.params.path.shape.transfer_id).toBeDefined();
  });
});
