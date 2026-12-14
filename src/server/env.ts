import { z } from "zod";

/** Server-side environment. NFR-6: the only required secret is SESSION_SECRET. */
const envSchema = z.object({
  SESSION_SECRET: z
    .string({ error: "SESSION_SECRET is required" })
    .min(32, { error: "SESSION_SECRET must be at least 32 characters" }),
});

export type ServerEnv = z.infer<typeof envSchema>;

export class EnvError extends Error {
  constructor(public readonly issues: string[]) {
    super(
      `Invalid server environment:\n${issues.map((i) => `  - ${i}`).join("\n")}\n` +
        "Copy .env.example to .env.local and fill it in.",
    );
    this.name = "EnvError";
  }
}

/** Parses an environment object. Throws EnvError listing every problem. Never echoes values. */
export function parseEnv(source: Record<string, string | undefined>): ServerEnv {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new EnvError(result.error.issues.map((issue) => issue.message));
  }
  return result.data;
}

let cached: ServerEnv | undefined;

/** The validated environment for this process, parsed once. */
export function getEnv(): ServerEnv {
  cached ??= parseEnv(process.env);
  return cached;
}
