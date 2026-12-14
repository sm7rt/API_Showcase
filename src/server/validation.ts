import type { z } from "zod";

/** Turns Zod issues into { "prefix.path": [messages] } for field-level errors in forms. */
export function fieldErrors(error: z.ZodError, prefix: string): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = [prefix, ...issue.path.map(String)].filter(Boolean).join(".");
    (fields[key] ??= []).push(issue.message);
  }
  return fields;
}
