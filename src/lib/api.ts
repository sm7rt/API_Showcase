/** Browser client for the app's own API routes (specs/core/design.md §5). */
import type { Cursor, SessionInfo } from "@/core/provider";
import type { ActionResult } from "@/core/result";
import type { ActionSummary } from "@/server/handlers/actions";
import type { SessionStatus } from "@/server/handlers/session";
import type { ApiErrorBody } from "@/server/http";

export type ApiError = ApiErrorBody["error"] & { status: number };
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

async function call<T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: init.body ? { "content-type": "application/json" } : undefined,
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    return {
      ok: false,
      error: { status: 0, code: "bad_request", message: "Could not reach the app server. Check your connection." },
    };
  }
  const body = await res.json().catch(() => null);
  if (res.ok) return { ok: true, data: body as T };
  const error = (body as ApiErrorBody | null)?.error;
  return {
    ok: false,
    error: { status: res.status, code: error?.code ?? "bad_request", message: error?.message ?? `HTTP ${res.status}`, ...error },
  };
}

export const api = {
  session: () => call<SessionStatus>("/api/session"),
  connect: (providerId: string, credentials: Record<string, string>) =>
    call<{ providerId: string; info: SessionInfo; warning?: string }>("/api/session", {
      method: "POST",
      body: JSON.stringify({ providerId, credentials }),
    }),
  disconnect: () => call<SessionStatus>("/api/session", { method: "DELETE" }),
  actions: (providerId: string) =>
    call<{ actions: ActionSummary[] }>(`/api/providers/${encodeURIComponent(providerId)}/actions`),
  execute: (
    providerId: string,
    actionId: string,
    params: { path?: Record<string, unknown>; query?: Record<string, unknown>; body?: unknown },
    cursor?: Cursor,
  ) =>
    call<ActionResult>(
      `/api/providers/${encodeURIComponent(providerId)}/actions/${encodeURIComponent(actionId)}/execute`,
      { method: "POST", body: JSON.stringify({ params, cursor }) },
    ),
};

/** Errors that mean the session is gone, so the user must reconnect. */
export function isSessionLost(error: ApiError): boolean {
  return error.code === "not_connected" || error.code === "session_expired" || error.code === "wrong_provider";
}
