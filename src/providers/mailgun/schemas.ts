/** Shared Zod pieces for Mailgun actions (MG-3.7). Skip and page values are set by the pager, not shown. */
import { z } from "zod";

/** A required text value with an example, e.g. text("Domain", "mg.example.com"). */
export const text = (label: string, example: string) =>
  z.string().trim().min(1, { error: `${label} is required` }).describe(`${label}, e.g. ${example}`);

export const optionalText = (description: string) => z.string().trim().min(1).optional().describe(description);
/** Text with line breaks, sent as typed (CORE-5.12), so no trim() here: blank text is refused instead. */
export const multiline = (label: string, description: string) =>
  z
    .string()
    .refine((s) => s.trim() !== "", { error: `${label} is required` })
    .describe(description)
    .meta({ "x-widget": "multiline" });

export const optionalFlag = (description: string) => z.boolean().optional().describe(description);

export const limit = (max: number) =>
  z.number().int().min(1).max(max).default(Math.min(20, max)).describe(`Items per page (1–${max})`);

export const domain = text("Domain", "mg.example.com");

/** Free-form JSON, edited as JSON. */
export const jsonObject = (description: string) =>
  z.record(z.string(), z.unknown()).describe(description).meta({ "x-widget": "json" });
export const jsonTexts = (description: string) =>
  z.array(z.string().min(1)).min(1).describe(description).meta({ "x-widget": "json" });

export const sortOrder = z.enum(["ascending", "descending"]).optional().describe("Sort direction");

/** A JSON list that may hold only these values. */
export const jsonChoices = <const T extends readonly [string, ...string[]]>(description: string, values: T) =>
  z.array(z.enum(values)).min(1).describe(`${description}, as a JSON list. Values: ${values.join(", ")}`).meta({ "x-widget": "json" });

export const EVENT_TYPES = [
  "accepted",
  "clicked",
  "opened",
  "unsubscribed",
  "delivered",
  "permanent_fail",
  "temporary_fail",
  "complained",
] as const;

/** The spec's update forms: every field optional, but an empty update is refused. */
export const atLeastOne = <T extends z.ZodRawShape>(shape: T) =>
  z.object(shape).refine((v) => Object.values(v).some((x) => x !== undefined), { error: "Change at least one field" });
