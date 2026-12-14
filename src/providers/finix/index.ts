/** The Finix provider. See specs/providers/finix/. */
import type { Provider } from "@/core/provider";
import { finixActions } from "./actions";
import { basicAuth, send } from "./client";
import {
  FINIX_ENVIRONMENTS,
  environmentOf,
  finixCredentialFields,
  finixCredentialsSchema,
  type FinixCredentials,
} from "./credentials";
import { applyCursor, nextCursor } from "./cursor";
import { normalizeError } from "./errors";
import { verify } from "./verify";

export const finix: Provider<FinixCredentials> = {
  id: "finix",
  name: "Finix",
  description: "Payments infrastructure: transfers, merchants, settlements, disputes and more.",
  logo: "/providers/finix.svg",
  available: true,
  credentialFields: finixCredentialFields,
  credentialsSchema: finixCredentialsSchema,
  environments: [...FINIX_ENVIRONMENTS],
  actions: finixActions,
  environmentOf,
  verify,
  send,
  normalizeError,
  nextCursor,
  applyCursor,
  /** CORE-3.4: the password and the Basic auth value built from it. */
  secretsOf: (creds) => [creds.password, basicAuth(creds)],
};
