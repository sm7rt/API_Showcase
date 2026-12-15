/** Run history (CORE-6.7). */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/core/result";
import { createFakeProvider } from "@/core/testing/fake-provider";
import { summarizeAction } from "@/server/handlers/actions";
import { summarizeProvider } from "@/server/handlers/providers";
import { HistoryDrawer } from "./history-drawer";
import { HISTORY_SIZE, SessionGate, addRun, useSession, type HistoryEntry } from "./session-context";

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
const replace = router.replace;
// Stable like Next's own router, so SessionGate's effect runs once.
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const fake = createFakeProvider();
const provider = summarizeProvider(fake);
const info = { environment: "test", label: "fake…123", attributes: {} };

function result(status: number, data: unknown = { id: "TH1" }): ActionResult {
  return { ok: status < 400, status, durationMs: 7, request: { method: "GET", path: "/things", query: {} }, data };
}

beforeEach(() => {
  session = undefined;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/session" && init?.method === "DELETE") return new Response(null, { status: 204 });
      if (url === "/api/session") return Response.json({ connected: true, providerId: "fake", info });
      return Response.json({ actions: fake.actions.map((a) => summarizeAction(a, info)) });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  replace.mockReset();
});

/** Exposes the context so tests can record runs and disconnect. */
let session: ReturnType<typeof useSession> | undefined;
function Probe() {
  const value = useSession();
  useEffect(() => {
    session = value;
  });
  return null;
}

async function renderGate() {
  render(
    <SessionGate provider={provider}>
      <Probe />
      <HistoryDrawer />
    </SessionGate>,
  );
  await screen.findByRole("button", { name: /History/ });
  // The probe copies the context in an effect, which can run after the first paint.
  await waitFor(() => expect(session).toBeDefined());
  return () => session!;
}

describe("addRun", () => {
  it(`CORE-6.7 keeps the newest ${HISTORY_SIZE} runs, newest first`, () => {
    let history: HistoryEntry[] = [];
    for (let id = 1; id <= HISTORY_SIZE + 5; id++) {
      history = addRun(history, { id, actionId: "things.list", actionName: "List things", at: id, result: result(200) });
    }
    expect(history).toHaveLength(HISTORY_SIZE);
    expect(history[0].id).toBe(HISTORY_SIZE + 5);
    expect(history.at(-1)!.id).toBe(6);
  });
});

describe("HistoryDrawer", () => {
  it("CORE-6.7 lists recorded runs and shows the chosen run's result", async () => {
    const ctx = await renderGate();
    act(() => {
      ctx().recordRun({ actionId: "things.list", actionName: "List things", result: result(200, { items: [] }) });
      ctx().recordRun({ actionId: "things.get", actionName: "Get a thing", result: result(404, { error: "nope" }) });
    });
    fireEvent.click(screen.getByRole("button", { name: "History (2)" }));

    const runs = within(await screen.findByRole("list", { name: "Runs" })).getAllByRole("button");
    expect(runs.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/^404Get a thing7 ms/),
      expect.stringMatching(/^200List things7 ms/),
    ]);
    expect(runs[0]).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("tab", { name: "Error" })).toBeInTheDocument();

    fireEvent.click(runs[1]);
    expect(runs[1]).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("tab", { name: "JSON" })).toBeInTheDocument();
  });

  it("CORE-6.7 says so when there are no runs", async () => {
    await renderGate();
    fireEvent.click(screen.getByRole("button", { name: "History (0)" }));
    expect(await screen.findByText("No runs yet.")).toBeInTheDocument();
  });

  it("CORE-6.8 keeps a downloaded file's description but not its bytes", async () => {
    const ctx = await renderGate();
    const file = { name: "a.pdf", type: "application/pdf", size: 3, data: "YWJj" };
    act(() => ctx().recordRun({ actionId: "things.get", actionName: "Get a thing", result: { ...result(200), file } }));
    await waitFor(() => expect(ctx().history[0].result.file).toEqual({ ...file, data: "" }));
  });

  it("CORE-6.7 clears the history on disconnect", async () => {
    const ctx = await renderGate();
    act(() => ctx().recordRun({ actionId: "things.list", actionName: "List things", result: result(200) }));
    expect(screen.getByRole("button", { name: "History (1)" })).toBeInTheDocument();
    await act(() => ctx().disconnect());
    await waitFor(() => expect(screen.getByRole("button", { name: "History (0)" })).toBeInTheDocument());
    expect(replace).toHaveBeenCalledWith("/");
  });
});
