/** Credential verification through GET /v4/domains?limit=1 (MG-2). */
import type { SessionInfo, VerifyResult } from "@/core/provider";
import { send } from "./client";
import type { MailgunCredentials } from "./credentials";
import { normalizeError } from "./errors";

export async function verify(creds: MailgunCredentials, signal: AbortSignal): Promise<VerifyResult> {
  const res = await send({ method: "GET", path: "/v4/domains", query: { limit: "1" } }, creds, signal);
  // MG-2.5: no characters of the key.
  const info: SessionInfo = { environment: creds.region, label: "API key", attributes: {} };

  if (res.status >= 200 && res.status < 300) return { ok: true, info };
  if (res.status === 403) {
    return { ok: true, info, warning: "This key is valid but cannot list domains; some actions may fail." };
  }
  if (res.status === 401) {
    return {
      ok: false,
      error: {
        category: "invalid_credentials",
        messages: [
          "Mailgun did not accept this API key.",
          "Domain sending keys can only send mail, so they can't be used here. Use an account API key.",
        ],
        raw: res.body,
      },
    };
  }
  return { ok: false, error: normalizeError(res) };
}
