/** Credential verification through GET /identities?limit=1 (FINIX-2). */
import type { SessionInfo, VerifyResult } from "@/core/provider";
import { send } from "./client";
import { environmentOf, maskUsername, type FinixCredentials } from "./credentials";
import { normalizeError } from "./errors";

export async function verify(creds: FinixCredentials, signal: AbortSignal): Promise<VerifyResult> {
  const res = await send({ method: "GET", path: "/identities", query: { limit: "1" } }, creds, signal);
  const role = res.headers["finix-apiuser-role"];
  const info: SessionInfo = {
    environment: creds.environment,
    label: maskUsername(creds.username),
    attributes: role ? { role } : {},
  };

  if (res.status >= 200 && res.status < 300) return { ok: true, info };

  if (res.status === 403) {
    // FINIX-2.4: authenticated, but this key cannot list identities.
    return { ok: true, info, warning: "These keys are valid but cannot list identities; some actions may fail." };
  }

  if (res.status === 401) {
    // FINIX-2.3
    const environment = environmentOf(creds).label;
    const messages = [`Invalid username or password for ${environment}.`];
    if (environmentOf(creds).production) messages.push("Sandbox and Live keys are separate.");
    return { ok: false, error: { category: "invalid_credentials", messages, raw: res.body } };
  }

  return { ok: false, error: normalizeError(res, info) };
}
