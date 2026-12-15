/** The action runner's confirmation step (CORE-5.5, 5.6). */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/core/result";
import { createFakeProvider } from "@/core/testing/fake-provider";
import { summarizeAction } from "@/server/handlers/actions";
import { summarizeProvider } from "@/server/handlers/providers";
import { ActionRunner } from "./action-runner";
import { confirmWord, needsConfirmation } from "./confirm-dialog";

const fake = createFakeProvider();
const provider = summarizeProvider(fake);
const session = vi.hoisted(() => ({ environment: "test", recordRun: vi.fn() }));

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("./session-context", () => ({
  useSession: () => {
    const info = { environment: session.environment, label: "fake…123", attributes: {} };
    return {
      provider,
      info,
      actions: fake.actions.map((a) => summarizeAction(a, info)),
      production: session.environment === "prod",
      handleApiError: () => false,
      recordRun: session.recordRun,
    };
  },
}));

const ok: ActionResult = {
  ok: true,
  status: 200,
  durationMs: 12,
  request: { method: "POST", path: "/things", query: {} },
  data: { id: "TH1" },
};

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  session.environment = "test";
  session.recordRun.mockReset();
  fetchMock = vi.fn(async () => new Response(JSON.stringify(ok), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

function runButton() {
  return screen.getByRole("button", { name: "Run" });
}

/** The modal hides the page behind it, so look inside the dialog. */
async function dialogRun() {
  const dialog = await screen.findByRole("dialog");
  return within(dialog).getByRole("button", { name: "Run" });
}

describe("confirmation rules", () => {
  it("CORE-5.5 asks before write and destructive actions only", () => {
    expect(needsConfirmation("read")).toBe(false);
    expect(needsConfirmation("write")).toBe(true);
    expect(needsConfirmation("destructive")).toBe(true);
  });

  it("CORE-5.6 needs a typed word only for destructive actions on production", () => {
    const live = { id: "live", production: true };
    const sandbox = { id: "sandbox", production: false };
    expect(confirmWord("destructive", live)).toBe("live");
    expect(confirmWord("destructive", sandbox)).toBeUndefined();
    expect(confirmWord("write", live)).toBeUndefined();
  });
});

describe("ActionRunner confirmation", () => {
  it("CORE-5.5 runs a read action without asking", async () => {
    render(<ActionRunner actionId="things.list" />);
    fireEvent.click(runButton());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("CORE-5.5 shows the request in a dialog and sends nothing on Cancel", async () => {
    render(<ActionRunner actionId="things.create" />);
    fireEvent.change(screen.getByLabelText(/Name/), { target: { value: "Widget" } });
    fireEvent.click(runButton());

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Run “Create a thing”?");
    expect(dialog).toHaveTextContent('"name": "Widget"');
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("CORE-5.5 runs a write action once confirmed", async () => {
    render(<ActionRunner actionId="things.create" />);
    fireEvent.change(screen.getByLabelText(/Name/), { target: { value: "Widget" } });
    fireEvent.click(runButton());
    fireEvent.click(await dialogRun());

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/providers/fake/actions/things.create/execute");
    expect(JSON.parse(init.body as string).params.body).toEqual({ name: "Widget" });
  });

  it("CORE-5.3 does not open the dialog while the inputs are invalid", () => {
    render(<ActionRunner actionId="things.create" />);
    fireEvent.click(runButton());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("CORE-5.6 needs no typed word for a destructive action outside production", async () => {
    render(<ActionRunner actionId="things.delete" />);
    fireEvent.change(screen.getByLabelText(/thing/i), { target: { value: "TH1" } });
    fireEvent.click(runButton());
    const confirm = await dialogRun();
    expect(screen.queryByLabelText(/to confirm/)).not.toBeInTheDocument();
    expect(confirm).toBeEnabled();
  });

  it("CORE-5.6 keeps Run disabled on production until the environment id is typed", async () => {
    session.environment = "prod";
    render(<ActionRunner actionId="things.delete" />);
    fireEvent.change(screen.getByLabelText(/thing/i), { target: { value: "TH1" } });
    fireEvent.click(runButton());
    const confirm = await dialogRun();
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/to confirm/), { target: { value: "Production" } });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/to confirm/), { target: { value: "prod" } });
    expect(confirm).toBeEnabled();

    fireEvent.click(confirm);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });

  it("CORE-6.7 records each finished run in the history", async () => {
    render(<ActionRunner actionId="things.list" />);
    fireEvent.click(runButton());
    await waitFor(() =>
      expect(session.recordRun).toHaveBeenCalledWith({ actionId: "things.list", actionName: "List things", result: ok }),
    );
  });

  it("CORE-5.3 shows server errors about the whole body, which no field can show", async () => {
    fetchMock.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            error: { code: "invalid_input", message: "Some inputs are missing or invalid.", fields: { body: ["Change something"] } },
          }),
          { status: 422 },
        ),
    );
    render(<ActionRunner actionId="things.create" />);
    fireEvent.change(screen.getByLabelText(/Name/), { target: { value: "Widget" } });
    fireEvent.click(runButton());
    fireEvent.click(await dialogRun());
    expect(await screen.findByText("Some inputs are missing or invalid. Change something")).toBeInTheDocument();
  });
});
