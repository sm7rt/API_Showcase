/** Shared Zod pieces for Finix actions (FINIX-3.3, 3.5). See design §3. */
import { z } from "zod";

/**
 * A Finix resource ID. Not checked by prefix: newer resources use long prefixes
 * (subscription_, balance_, …), and a wrong ID comes back as Finix's 404.
 */
export const finixId = (label: string, example: string) =>
  z.string().trim().min(1, { error: `${label} ID is required` }).describe(`${label} ID, e.g. ${example}`);

/** FINIX-3.3: 1–100, default 20. */
export const limit = z.number().int().min(1).max(100).default(20).describe("Items per page (1–100)");

const dateTime = (description: string) => z.iso.datetime({ offset: true }).optional().describe(description);

export const createdAfter = dateTime("Only items created at or after this time");
export const createdBefore = dateTime("Only items created at or before this time");

/** Query for top-level list endpoints: limit, created_at range, plus per-resource filters. */
export function listQuery<F extends z.ZodRawShape>(filters: F = {} as F) {
  return z.object({ limit, "created_at.gte": createdAfter, "created_at.lte": createdBefore, ...filters });
}

/** Query for nested list endpoints, which take only limit. */
export const limitOnly = z.object({ limit });

/** FINIX-3.5: amounts in the smallest currency unit. */
export const amount = z
  .number()
  .int()
  .min(1)
  .describe("Amount in cents, e.g. 1050 for $10.50")
  .meta({ "x-unit": "cents" });

export const currency = z.enum(["USD", "CAD"]).default("USD").describe("Currency");

export const tags = z.record(z.string(), z.string()).describe("Key–value tags");

/** Prefilled with a new UUID so submitting the same form twice cannot charge twice (design §3 Phase B). */
export const idempotencyId = z
  .string()
  .trim()
  .min(1)
  .describe("Finix returns the original instead of creating a duplicate when this ID was already used")
  .meta({ "x-generate": "uuid" })
  .optional();

export const statementDescriptor = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .describe("Text on the buyer's card statement (max 20 characters)")
  .optional();

export const optionalText = (description: string) => z.string().trim().min(1).optional().describe(description);
