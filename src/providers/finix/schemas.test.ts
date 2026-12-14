import { describe, expect, it } from "vitest";
import { z } from "zod";
import { amount, currency, finixId, limit, listQuery, tags } from "./schemas";

describe("Finix schemas", () => {
  it("FINIX-3.3 limit is 1–100 with default 20", () => {
    expect(limit.parse(undefined)).toBe(20);
    expect(limit.safeParse(0).success).toBe(false);
    expect(limit.safeParse(101).success).toBe(false);
    expect(limit.safeParse(100).success).toBe(true);
  });

  it("accepts IDs with old and new prefixes", () => {
    const id = finixId("Balance", "balance_arFk…");
    expect(id.parse(" balance_arFkdywwGfyyZefsw3z2bV ")).toBe("balance_arFkdywwGfyyZefsw3z2bV");
    expect(id.parse("TR5vC8e7b6mKvqyt8GGgBgik")).toBe("TR5vC8e7b6mKvqyt8GGgBgik");
    expect(id.safeParse("  ").success).toBe(false);
    expect(z.toJSONSchema(id)).toMatchObject({ type: "string", description: "Balance ID, e.g. balance_arFk…" });
  });

  it("FINIX-3.3 list queries take limit, a created_at range and filters", () => {
    const q = listQuery({ state: z.enum(["PENDING", "SUCCEEDED"]).optional() });
    expect(q.parse({})).toEqual({ limit: 20 });
    expect(q.parse({ "created_at.gte": "2026-12-01T00:00:00Z", state: "PENDING" })).toEqual({
      limit: 20,
      "created_at.gte": "2026-12-01T00:00:00Z",
      state: "PENDING",
    });
    expect(q.safeParse({ "created_at.gte": "yesterday" }).success).toBe(false);
    const json = z.toJSONSchema(q, { io: "input" }) as { properties: Record<string, { format?: string }> };
    expect(json.properties["created_at.gte"].format).toBe("date-time");
  });

  it("FINIX-3.5 amounts are whole cents and carry a cents hint for the form", () => {
    expect(amount.safeParse(10.5).success).toBe(false);
    expect(amount.safeParse(0).success).toBe(false);
    expect(z.toJSONSchema(amount)).toMatchObject({ type: "integer", "x-unit": "cents" });
  });

  it("currency defaults to USD; tags are string maps", () => {
    expect(currency.parse(undefined)).toBe("USD");
    expect(tags.safeParse({ order: "42" }).success).toBe(true);
    expect(tags.safeParse({ order: 42 }).success).toBe(false);
  });
});
