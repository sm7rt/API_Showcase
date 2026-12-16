/**
 * POST/GET/DELETE /api/session (CORE-2.3–2.7, CORE-3). See specs/core/design.md §4.
 */
import { z } from "zod";
import { errorFromThrown, withTimeout, type ErrorCategory, type NormalizedError } from "@/core/errors";
import type { SessionInfo } from "@/core/provider";
import { redact } from "@/core/redact";
import type { ServerDeps } from "../deps";
import { apiError, badOrigin, json, readJson } from "../http";
import { passesOriginCheck } from "../origin";
import { clearedSessionCookie, readSession, sealSession, sessionCookie } from "../session";
import { fieldErrors } from "../validation";

export const VERIFY_TIMEOUT_MS = 15_000;

const startBody = z.object({
  providerId: z.string().min(1),
  credentials: z.record(z.string(), z.string()),
});

export interface SessionStatus {
  connected: boolean;
  providerId?: string;
  info?: SessionInfo;
  expired?: boolean;
}

/** HTTP status for a failed verification, by category. */
const VERIFY_STATUS: Partial<Record<ErrorCategory, number>> = {
  invalid_credentials: 401,
  forbidden: 403,
  timeout: 504,
  network: 502,
  upstream: 502,
  rate_limited: 429,
};

export async function startSession(request: Request, deps: ServerDeps): Promise<Response> {
  if (!passesOriginCheck(request)) return badOrigin();

  const parsed = startBody.safeParse(await readJson(request));
  if (!parsed.success) {
    return apiError(400, "bad_request", "Expected { providerId, credentials }.", {
      fields: fieldErrors(parsed.error, ""),
    });
  }
  const { providerId, credentials } = parsed.data;

  const provider = deps.providers.find((p) => p.id === providerId);
  if (!provider) return apiError(404, "not_found", `Unknown provider "${providerId}".`);
  if (!provider.available) return apiError(400, "provider_unavailable", `${provider.name} is not available yet.`);

  const creds = provider.credentialsSchema.safeParse(credentials);
  if (!creds.success) {
    return apiError(422, "invalid_input", "Some credential fields are missing or invalid.", {
      fields: fieldErrors(creds.error, "credentials"),
    });
  }

  let failure: NormalizedError | undefined;
  let info: SessionInfo | undefined;
  let warning: string | undefined;
  try {
    const result = await withTimeout((signal) => provider.verify(creds.data, signal), VERIFY_TIMEOUT_MS, request.signal);
    if (result.ok && result.info) {
      info = result.info;
      warning = result.warning;
    } else {
      failure = result.error ?? { category: "unknown", messages: ["The credentials could not be verified."] };
    }
  } catch (error) {
    failure = errorFromThrown(error);
  }

  // Read after the call: a provider may have fetched a token while verifying (CORE-3.4).
  const secrets = provider.secretsOf(creds.data);
  if (failure) {
    const safe = redact(failure, secrets);
    deps.logger.info("session.verify_failed", { provider: provider.id, category: safe.category });
    return apiError(VERIFY_STATUS[safe.category] ?? 400, "verification_failed", safe.messages[0] ?? "Verification failed.", {
      detail: safe,
    });
  }

  const seal = await sealSession(
    { providerId: provider.id, creds: creds.data, info: info!, lastSeen: deps.now() },
    deps.secret(),
  );
  deps.logger.info("session.start", { provider: provider.id, environment: info!.environment });
  return json(
    redact({ providerId: provider.id, info: info!, ...(warning ? { warning } : {}) }, secrets),
    { cookie: sessionCookie(seal, request) },
  );
}

export async function getSessionStatus(request: Request, deps: ServerDeps): Promise<Response> {
  const state = await readSession(request, deps.secret(), deps.now());
  if (state.status === "active") {
    const { session } = state;
    const seal = await sealSession({ ...session, lastSeen: deps.now() }, deps.secret());
    const body: SessionStatus = { connected: true, providerId: session.providerId, info: session.info };
    return json(body, { cookie: sessionCookie(seal, request) });
  }
  if (state.status === "expired") {
    const body: SessionStatus = { connected: false, expired: true };
    return json(body, { cookie: clearedSessionCookie(request) });
  }
  return json({ connected: false } satisfies SessionStatus);
}

export async function endSession(request: Request, deps: ServerDeps): Promise<Response> {
  if (!passesOriginCheck(request)) return badOrigin();
  const state = await readSession(request, deps.secret(), deps.now());
  if (state.status === "active") deps.logger.info("session.end", { provider: state.session.providerId });
  return json({ connected: false } satisfies SessionStatus, { cookie: clearedSessionCookie(request) });
}
