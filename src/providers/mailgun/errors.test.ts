import { describe, expect, it } from "vitest";
import { normalizeError } from "./errors";

const error = (status: number, body: unknown = { message: "why" }) => normalizeError({ status, headers: {}, body });

describe("Mailgun errors", () => {
  it.each([
    [400, "validation"],
    [401, "invalid_credentials"],
    [403, "forbidden"],
    [404, "not_found"],
    [409, "conflict"],
    [420, "rate_limited"],
    [429, "rate_limited"],
    [500, "upstream"],
    [503, "upstream"],
  ])("MG-5.2 maps %i to %s", (status, category) => {
    expect(error(status).category).toBe(category);
  });

  it("MG-5.1 shows Mailgun's message, or the status when there is none", () => {
    expect(error(404, { message: "Message not found" }).messages).toEqual(["Message not found"]);
    expect(error(404, null).messages).toEqual(["Mailgun returned HTTP 404."]);
  });

  it.each([401, 403])("MG-5.3 explains that a %i may be the key's role", (status) => {
    expect(error(status, { message: "Forbidden" }).messages).toEqual([
      "Mailgun refused this action. Your key's role may not allow it.",
      "Forbidden",
    ]);
  });
});
