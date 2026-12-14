/**
 * Session check for routes under /api/providers/:id. Refreshes the idle timer
 * on every authenticated request (CORE-3.3).
 */
import type { Provider } from "@/core/provider";
import type { ServerDeps } from "./deps";
import { apiError } from "./http";
import { clearedSessionCookie, readSession, sealSession, sessionCookie, type SessionData } from "./session";

export type AuthResult =
  | { ok: true; session: SessionData; provider: Provider; cookie: string }
  | { ok: false; response: Response };

export async function authenticate(request: Request, deps: ServerDeps, providerId: string): Promise<AuthResult> {
  const provider = deps.providers.find((p) => p.id === providerId);
  if (!provider) return { ok: false, response: apiError(404, "not_found", `Unknown provider "${providerId}".`) };

  const state = await readSession(request, deps.secret(), deps.now());
  if (state.status === "none") {
    return { ok: false, response: apiError(401, "not_connected", "Connect to a provider first.") };
  }
  if (state.status === "expired") {
    return {
      ok: false,
      response: apiError(401, "session_expired", "Your session ended after 30 minutes without activity.", {
        cookie: clearedSessionCookie(request),
      }),
    };
  }
  if (state.session.providerId !== provider.id) {
    return {
      ok: false,
      response: apiError(403, "wrong_provider", `This session is connected to "${state.session.providerId}".`),
    };
  }

  const refreshed = { ...state.session, lastSeen: deps.now() };
  const cookie = sessionCookie(await sealSession(refreshed, deps.secret()), request);
  return { ok: true, session: refreshed, provider, cookie };
}
