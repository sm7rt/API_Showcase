"use client";

/**
 * Session and catalog for everything under /[provider] (CORE-2.6, 2.7, CORE-4).
 * Without a session for this provider, sends the user back to the platform list.
 * Also keeps the run history (CORE-6.7): in memory only, gone on disconnect.
 */
import { useRouter } from "next/navigation";
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SessionInfo } from "@/core/provider";
import type { ActionResult } from "@/core/result";
import { api, isSessionLost, type ApiError } from "@/lib/api";
import type { ProviderSummary } from "@/server/handlers/providers";
import type { ActionSummary } from "@/server/handlers/actions";

/** CORE-6.7: how many runs the history keeps. */
export const HISTORY_SIZE = 20;

export interface HistoryEntry {
  id: number;
  actionId: string;
  actionName: string;
  /** When the run finished, in ms since the epoch. */
  at: number;
  result: ActionResult;
}

/** Newest first, at most `size` entries. */
export function addRun(history: HistoryEntry[], entry: HistoryEntry, size = HISTORY_SIZE): HistoryEntry[] {
  return [entry, ...history].slice(0, size);
}

interface SessionContextValue {
  provider: ProviderSummary;
  info: SessionInfo;
  actions: ActionSummary[];
  production: boolean;
  disconnect(): Promise<void>;
  /** Call with any API error; returns true if it ended the session. */
  handleApiError(error: ApiError): boolean;
  history: HistoryEntry[];
  recordRun(run: Omit<HistoryEntry, "id" | "at">): void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function useSession(): SessionContextValue {
  const value = use(SessionContext);
  if (!value) throw new Error("useSession must be used inside <SessionGate>");
  return value;
}

type State =
  | { status: "loading" }
  | { status: "ready"; info: SessionInfo; actions: ActionSummary[] }
  | { status: "error"; message: string };

export function SessionGate({ provider, children }: { provider: ProviderSummary; children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<State>({ status: "loading" });
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const nextId = useRef(1);

  const leave = useCallback(
    (reason?: string) => {
      setHistory([]);
      router.replace(reason ? `/?notice=${encodeURIComponent(reason)}` : "/");
    },
    [router],
  );

  const recordRun = useCallback((run: Omit<HistoryEntry, "id" | "at">) => {
    // CORE-6.8: up to 20 files of 10 MB would be too much memory; keep only what describes them.
    const result = run.result.file ? { ...run.result, file: { ...run.result.file, data: "" } } : run.result;
    const entry = { ...run, result, id: nextId.current++, at: Date.now() };
    setHistory((all) => addRun(all, entry));
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const session = await api.session();
      if (cancelled) return;
      if (!session.ok) return setState({ status: "error", message: session.error.message });
      if (!session.data.connected || session.data.providerId !== provider.id || !session.data.info) {
        return leave(session.data.expired ? "expired" : undefined);
      }
      const catalog = await api.actions(provider.id);
      if (cancelled) return;
      if (!catalog.ok) {
        if (isSessionLost(catalog.error)) return leave("expired");
        return setState({ status: "error", message: catalog.error.message });
      }
      setState({ status: "ready", info: session.data.info, actions: catalog.data.actions });
    })();
    return () => {
      cancelled = true;
    };
  }, [provider.id, leave]);

  const value = useMemo<SessionContextValue | null>(() => {
    if (state.status !== "ready") return null;
    const production = provider.environments.find((e) => e.id === state.info.environment)?.production ?? false;
    return {
      provider,
      info: state.info,
      actions: state.actions,
      production,
      async disconnect() {
        await api.disconnect();
        leave();
      },
      handleApiError(error) {
        if (!isSessionLost(error)) return false;
        leave("expired");
        return true;
      },
      history,
      recordRun,
    };
  }, [state, provider, leave, history, recordRun]);

  if (state.status === "loading") {
    return <p className="p-8 text-muted-foreground" role="status">Connecting to {provider.name}…</p>;
  }
  if (state.status === "error") {
    return (
      <p className="p-8 text-destructive" role="alert">
        {state.message}
      </p>
    );
  }
  return <SessionContext value={value}>{children}</SessionContext>;
}
