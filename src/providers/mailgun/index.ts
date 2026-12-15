/** The Mailgun provider. See specs/providers/mailgun/. */
import type { Provider } from "@/core/provider";
import { mailgunActions } from "./actions";
import { basicAuth, send } from "./client";
import {
  MAILGUN_REGIONS,
  environmentOf,
  mailgunCredentialFields,
  mailgunCredentialsSchema,
  type MailgunCredentials,
} from "./credentials";
import { normalizeError } from "./errors";
import { applyCursor, nextCursor } from "./paging";
import { verify } from "./verify";

export const mailgun: Provider<MailgunCredentials> = {
  id: "mailgun",
  name: "Mailgun",
  description: "Email delivery: domains, events, logs, suppressions, templates, mailing lists and more.",
  logo: "/providers/mailgun.svg",
  available: true,
  credentialFields: mailgunCredentialFields,
  credentialsSchema: mailgunCredentialsSchema,
  environments: [...MAILGUN_REGIONS],
  actions: mailgunActions,
  environmentOf,
  verify,
  send,
  normalizeError,
  nextCursor,
  applyCursor,
  /** CORE-3.4: the key and the Basic auth value built from it. */
  secretsOf: (creds) => [creds.apiKey, basicAuth(creds)],
};
