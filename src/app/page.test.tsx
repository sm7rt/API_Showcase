import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Home from "./page";

let search = "";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search) }));

describe("Home page", () => {
  it("renders the app heading", () => {
    render(<Home />);
    expect(screen.getByRole("heading", { level: 1, name: "API Showcase" })).toBeInTheDocument();
  });

  it("CORE-1.1 CORE-1.2 lists registered providers, linking to their credential form", () => {
    render(<Home />);
    expect(screen.getByRole("link", { name: /Finix/ })).toHaveAttribute("href", "/connect/finix");
  });

  it("CORE-3.3 explains an expired session", () => {
    search = "notice=expired";
    render(<Home />);
    expect(screen.getByRole("status")).toHaveTextContent("30 minutes without activity");
    search = "";
  });
});
