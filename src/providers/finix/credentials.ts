/** Finix credentials and environments (FINIX-1.1–1.3, FINIX-2.5). */
import { z } from "zod";
import type { CredentialField, EnvironmentDef } from "@/core/provider";

export const FINIX_ENVIRONMENTS = [
  { id: "sandbox", label: "Sandbox", production: false },
  { id: "live", label: "Live", production: true },
] as const satisfies readonly EnvironmentDef[];

export type FinixEnvironment = (typeof FINIX_ENVIRONMENTS)[number]["id"];

export const BASE_URLS: Record<FinixEnvironment, string> = {
  sandbox: "https://finix.sandbox-payments-api.com",
  live: "https://finix.live-payments-api.com",
};

export const finixCredentialsSchema = z.object({
  username: z.string().trim().min(1, { error: "API username is required" }),
  password: z.string().min(1, { error: "API password is required" }),
  environment: z.enum(["sandbox", "live"]),
});

export type FinixCredentials = z.infer<typeof finixCredentialsSchema>;

const WHERE = "Finix Dashboard → Developers → API Keys.";

export const finixCredentialFields: CredentialField[] = [
  {
    name: "username",
    label: "API username",
    type: "text",
    required: true,
    help: `Starts with "US", e.g. US6RE3TRcse4wjkgDCkaLckN. Find it in the ${WHERE}`,
  },
  {
    name: "password",
    label: "API password",
    type: "secret",
    required: true,
    help: `Shown only once, when the key is created in the ${WHERE}`,
  },
  {
    name: "environment",
    label: "Environment",
    type: "select",
    required: true,
    options: FINIX_ENVIRONMENTS.map((e) => ({ value: e.id, label: e.label })),
    help: "Sandbox and Live keys are separate. Live moves real money.",
  },
];

export function environmentOf(creds: FinixCredentials): EnvironmentDef {
  return FINIX_ENVIRONMENTS.find((e) => e.id === creds.environment)!;
}

/** FINIX-2.5: first 4 and last 3 characters, e.g. US6R…ckN. */
export function maskUsername(username: string): string {
  if (username.length <= 8) return `${username.slice(0, 2)}…`;
  return `${username.slice(0, 4)}…${username.slice(-3)}`;
}
