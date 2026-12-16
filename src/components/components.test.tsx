/** Rendering tests for the credential form and result view. */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/core/result";
import { createFakeProvider } from "@/core/testing/fake-provider";
import { summarizeAction } from "@/server/handlers/actions";
import { summarizeProvider } from "@/server/handlers/providers";
import { CredentialForm } from "./credential-form";
import { ResultView } from "./result-view";
import { SchemaForm } from "./schema-form";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));

afterEach(() => {
  vi.unstubAllGlobals();
  push.mockReset();
});

const provider = summarizeProvider(createFakeProvider());

function respond(status: number, body: unknown) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("CredentialForm", () => {
  it("CORE-2.1 CORE-2.2 renders the declared fields with the secret masked", () => {
    render(<CredentialForm provider={provider} />);
    expect(screen.getByLabelText(/API key/, { selector: "input" })).toHaveAttribute("type", "password");
    expect(screen.getByLabelText(/Environment/)).toHaveValue("test");
    fireEvent.click(screen.getByRole("button", { name: "Show API key" }));
    expect(screen.getByLabelText(/API key/, { selector: "input" })).toHaveAttribute("type", "text");
  });

  it("CORE-2.3 checks required fields locally before calling the server", () => {
    const fetchMock = respond(200, {});
    render(<CredentialForm provider={provider} />);
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    expect(screen.getByText("API key is required")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("CORE-2.5 shows the reason and clears the secret on failure", async () => {
    respond(401, {
      error: {
        code: "verification_failed",
        message: "Invalid API key",
        detail: { category: "invalid_credentials", messages: ["Invalid API key"] },
      },
    });
    render(<CredentialForm provider={provider} />);
    fireEvent.change(screen.getByLabelText(/API key/, { selector: "input" }), { target: { value: "wrong" } });
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Invalid credentials")).toBeInTheDocument();
    expect(within(alert).getByText("Invalid API key")).toBeInTheDocument();
    expect(screen.getByLabelText(/API key/, { selector: "input" })).toHaveValue("");
    expect(screen.getByLabelText(/Environment/)).toHaveValue("test");
  });

  it("CORE-2.4 goes to the catalog on success, passing any warning", async () => {
    const fetchMock = respond(200, { providerId: "fake", info: {}, warning: "Limited key" });
    render(<CredentialForm provider={provider} />);
    fireEvent.change(screen.getByLabelText(/API key/, { selector: "input" }), { target: { value: "fake-key-123" } });
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/fake?warning=Limited%20key"));
    expect(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)).toEqual({
      providerId: "fake",
      credentials: { apiKey: "fake-key-123", environment: "test" },
    });
  });
});

describe("ResultView", () => {
  const session = { environment: "test", label: "x", attributes: {} };
  const list = summarizeAction(createFakeProvider().actions[0], session);
  const base: ActionResult = {
    ok: true,
    status: 200,
    durationMs: 12,
    requestId: "req-1",
    request: { method: "GET", path: "/things", query: { limit: "20" } },
  };

  it("CORE-6.1 CORE-6.3 CORE-6.6 shows the status line and a table with ID links", () => {
    render(
      <ResultView
        result={{ ...base, data: {}, items: [{ id: "TH1", owner: "OW1" }, { id: "TH2", owner: null }] }}
        action={list}
        providerId="fake"
      />,
    );
    expect(screen.getByText("HTTP 200")).toBeInTheDocument();
    expect(screen.getByText("req-1")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Table (2)" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "OW1" })).toHaveAttribute("href", "/fake/owners.get?owner_id=OW1");
    expect(screen.getAllByRole("row")).toHaveLength(3);
  });

  it("CORE-6.5 shows a failure's plain-language messages", () => {
    render(
      <ResultView
        result={{ ...base, ok: false, status: 404, error: { category: "not_found", messages: ["TR9 was not found"], raw: { a: 1 } } }}
        action={list}
        providerId="fake"
      />,
    );
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.getByText("Not found")).toBeInTheDocument();
    expect(screen.getByText("TR9 was not found")).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "JSON" })).toBeNull();
  });

  it("CORE-6.1 says when there was no response", () => {
    render(
      <ResultView
        result={{ ...base, ok: false, status: 0, requestId: undefined, error: { category: "timeout", messages: ["Took too long"] } }}
        action={list}
        providerId="fake"
      />,
    );
    expect(screen.getByText("No response")).toBeInTheDocument();
  });
});

describe("ResultView for GraphQL", () => {
  it("CORE-6.2 opens the record itself, which GraphQL nests one level deeper", () => {
    const result: ActionResult = {
      ok: true,
      status: 200,
      durationMs: 1,
      request: { method: "POST", path: "/graphql.json", query: {} },
      data: { data: { thing: { title: "Shirt" } } },
    };
    const base = summarizeAction(createFakeProvider().actions[1], { environment: "test", label: "", attributes: {} });
    const { unmount } = render(<ResultView result={result} action={{ ...base, graphql: "{ thing { title } }" }} providerId="fake" />);
    expect(screen.getByText('"Shirt"').closest("details")).toHaveAttribute("open");
    unmount();
    render(<ResultView result={result} action={base} providerId="fake" />);
    expect(screen.getByText('"Shirt"').closest("details")).not.toHaveAttribute("open");
  });
});

describe("ResultView for a GraphQL mutation", () => {
  it("CORE-6.2 CORE-6.6 shows the changed record and its link without opening anything", () => {
    const result: ActionResult = {
      ok: true,
      status: 200,
      durationMs: 1,
      request: { method: "POST", path: "/graphql.json", query: {} },
      data: { data: { thingCreate: { thing: { id: "TH7" }, userErrors: [] } } },
    };
    const base = summarizeAction(createFakeProvider().actions[1], { environment: "test", label: "", attributes: {} });
    const links = [{ field: "id", actionId: "things.get", param: "id" }];
    const action = { ...base, kind: "write" as const, graphql: "mutation { thingCreate { thing { id } } }", result: { links } };
    render(<ResultView result={result} action={action} providerId="fake" />);
    const link = screen.getByRole("link", { name: /TH7/ });
    expect(link.closest("details")).toHaveAttribute("open");
    expect(link).toHaveAttribute("href", "/fake/things.get?id=TH7");
  });
});

describe("ResultView with a file", () => {
  const session = { environment: "test", label: "x", attributes: {} };
  const action = summarizeAction(createFakeProvider().actions[1], session);
  const file = { name: "evidence.pdf", type: "application/pdf", size: 3, data: "YWJj" };
  const result: ActionResult = {
    ok: true,
    status: 200,
    durationMs: 5,
    request: { method: "GET", path: "/things/TH1", query: {} },
    file,
  };

  it("CORE-6.8 shows the file's name, type and size and saves it", () => {
    const createObjectURL = vi.fn(() => "blob:x");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<ResultView result={result} action={action} providerId="fake" />);
    expect(screen.getByRole("tab", { name: "File" })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("tab", { name: "JSON" })).not.toBeInTheDocument();
    expect(screen.getByText("evidence.pdf")).toBeInTheDocument();
    expect(screen.getByText("application/pdf · 3 B")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(click).toHaveBeenCalled();
    click.mockRestore();
  });

  it("CORE-6.8 explains that history keeps no file contents", () => {
    render(<ResultView result={{ ...result, file: { ...file, data: "" } }} action={action} providerId="fake" />);
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(screen.getByText(/Run the action again to save it/)).toBeInTheDocument();
  });
});

describe("SchemaForm multi-line field", () => {
  it("CORE-5.12 NFR-3 shows a text box tied to its label, help and error, and keeps line breaks", () => {
    const onChange = vi.fn();
    render(
      <SchemaForm
        section="body"
        fields={[{ name: "text", label: "Text", kind: "multiline", required: true, description: "Plain text content" }]}
        values={{ text: "Hi" }}
        errors={{ "body.text": ["is too long"] }}
        onChange={onChange}
      />,
    );
    const box = screen.getByLabelText(/Text/);
    expect(box.tagName).toBe("TEXTAREA");
    expect(box).toHaveAccessibleDescription("Plain text content is too long");
    expect(box).toBeInvalid();
    fireEvent.change(box, { target: { value: "Hi\n  Jo" } });
    expect(onChange).toHaveBeenCalledWith({ text: "Hi\n  Jo" });
  });
});

describe("SchemaForm file field", () => {
  const fields = [{ name: "file", label: "File", kind: "file" as const, required: true }];

  it("CORE-5.9 reads the picked file as base64 with its name, type and size", async () => {
    const onChange = vi.fn();
    render(<SchemaForm section="body" fields={fields} values={{}} errors={{}} onChange={onChange} />);
    const file = new File(["abc"], "a.txt", { type: "text/plain" });
    fireEvent.change(screen.getByLabelText(/File/), { target: { files: [file] } });
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({ file: { name: "a.txt", type: "text/plain", size: 3, data: "YWJj" } }),
    );
  });

  it("CORE-5.9 refuses a file over 10 MB without reading it", async () => {
    const onChange = vi.fn();
    render(<SchemaForm section="body" fields={fields} values={{}} errors={{}} onChange={onChange} />);
    const file = new File(["x"], "big.pdf", { type: "application/pdf" });
    Object.defineProperty(file, "size", { value: 11 * 1024 * 1024 });
    fireEvent.change(screen.getByLabelText(/File/), { target: { files: [file] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("big.pdf is 11.0 MB; files can be at most 10 MB.");
    expect(onChange).toHaveBeenCalledWith({ file: undefined });
  });
});

