import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { RequestPreview } from "./request-preview";

it("CORE-5.11 the preview names the form encoding", () => {
  render(<RequestPreview request={{ method: "POST", path: "/x", query: {}, body: { a: 1 }, encoding: "form" }} />);
  expect(screen.getByText("application/x-www-form-urlencoded")).toBeInTheDocument();
});
