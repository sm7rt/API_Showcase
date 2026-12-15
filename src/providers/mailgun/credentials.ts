/** Mailgun credentials and regions (MG-1.1–1.4). */
import { z } from "zod";
import type { CredentialField, EnvironmentDef } from "@/core/provider";

/** MG-1.4: every region is the real account, so each one counts as production. */
export const MAILGUN_REGIONS = [
  { id: "us", label: "US", production: true },
  { id: "eu", label: "EU", production: true },
  { id: "au", label: "AU", production: true },
] as const satisfies readonly EnvironmentDef[];

export type MailgunRegion = (typeof MAILGUN_REGIONS)[number]["id"];

export const BASE_URLS: Record<MailgunRegion, string> = {
  us: "https://api.mailgun.net",
  eu: "https://api.eu.mailgun.net",
  au: "https://api.au.mailgun.net",
};

export const mailgunCredentialsSchema = z.object({
  apiKey: z.string().trim().min(1, { error: "API key is required" }),
  region: z.enum(["us", "eu", "au"]),
});

export type MailgunCredentials = z.infer<typeof mailgunCredentialsSchema>;

export const mailgunCredentialFields: CredentialField[] = [
  {
    name: "apiKey",
    label: "API key",
    type: "secret",
    required: true,
    help: "Your MAILGUN_API_KEY. Find it in the Mailgun Dashboard → Account Settings → API keys. Domain sending keys can't be used here.",
  },
  {
    name: "region",
    label: "Region",
    type: "select",
    required: true,
    options: MAILGUN_REGIONS.map((r) => ({ value: r.id, label: r.label })),
    help: "Each domain belongs to one region. The same key works in US and EU but shows different domains. AU is contract-only and has its own keys.",
  },
];

export function environmentOf(creds: MailgunCredentials): EnvironmentDef {
  return MAILGUN_REGIONS.find((r) => r.id === creds.region)!;
}
