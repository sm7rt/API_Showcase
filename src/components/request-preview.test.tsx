import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { RequestPreview } from "./request-preview";

it("CORE-5.11 the preview names the form encoding", () => {
  render(<RequestPreview request={{ method: "POST", path: "/x", query: {}, body: { a: 1 }, encoding: "form" }} />);
  expect(screen.getByText("application/x-www-form-urlencoded")).toBeInTheDocument();
});

it("CORE-5.14 the preview shows a GraphQL document as text, then its variables", () => {
  const query = "query thing($id: ID!) {\n  thing(id: $id) { id }\n}";
  render(<RequestPreview request={{ method: "POST", path: "/graphql.json", query: {}, body: { query, variables: { id: "T1" } } }} />);
  expect(screen.getByText((_, el) => el?.tagName === "PRE" && el.textContent === query)).toBeInTheDocument();
  expect(screen.getByText(/"id": "T1"/)).toBeInTheDocument();
});

it("CORE-5.14 other bodies with a query field stay JSON", () => {
  render(<RequestPreview request={{ method: "POST", path: "/x", query: {}, body: { query: "a", limit: 1 } }} />);
  expect(screen.getByText(/"limit": 1/)).toBeInTheDocument();
});
