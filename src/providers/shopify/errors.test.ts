import { describe, expect, it } from "vitest";
import { isFailure, normalizeError } from "./errors";

const res = (body: unknown, status = 200) => ({ status, headers: {}, body });
const gql = (code: string, message = "m") => res({ errors: [{ message, extensions: { code } }] });

describe("Shopify errors", () => {
  it("SHOP-5.1 finds failures sent with HTTP 200", () => {
    expect(isFailure(gql("THROTTLED"))).toBe(true);
    expect(isFailure(res({ data: { products: null }, errors: [{ message: "m" }] }))).toBe(true);
    expect(isFailure(res({ data: { productCreate: { product: null, userErrors: [{ message: "m" }] } } }))).toBe(true);
    expect(isFailure(res({ data: { orderCancel: { orderCancelUserErrors: [{ message: "m" }] } } }))).toBe(true);
  });

  it("SHOP-5.1 leaves successful answers alone", () => {
    expect(isFailure(res({ data: { productCreate: { userErrors: [] } } }))).toBe(false);
    expect(isFailure(res({ data: { order: { merchantEditableErrors: ["Order is archived"] } } }))).toBe(false);
    expect(isFailure(res({ data: { product: null } }))).toBe(false);
    expect(isFailure(res(null))).toBe(false);
  });

  it.each([
    ["ACCESS_DENIED", "forbidden"],
    ["SHOP_INACTIVE", "forbidden"],
    ["THROTTLED", "rate_limited"],
    ["MAX_COST_EXCEEDED", "validation"],
    ["INTERNAL_SERVER_ERROR", "upstream"],
    ["undefinedField", "validation"],
  ])("SHOP-5.4 maps %s to %s", (code, category) => {
    expect(normalizeError(gql(code)).category).toBe(category);
  });

  it("SHOP-5.3 explains a missing access scope and keeps Shopify's message", () => {
    const { messages, raw } = normalizeError(gql("ACCESS_DENIED", "Access denied for orders field. Required access: `read_orders` access scope."));
    expect(messages[0]).toContain("may lack an access scope");
    expect(messages[1]).toContain("`read_orders`");
    expect(raw).toBeDefined();
  });

  it("SHOP-5.7 says the change was made when only part of the result was refused", () => {
    const denied = { message: "Access denied for email field.", path: ["orderClose", "order", "email"], extensions: { code: "ACCESS_DENIED" } };
    const partly = res({ data: { orderClose: { order: { id: "1", email: null }, userErrors: [] } }, errors: [denied] });
    expect(isFailure(partly)).toBe(true);
    expect(normalizeError(partly).messages[0]).toContain("made this change");
    // Refused altogether, refused by a user error, or only a query: nothing changed.
    for (const data of [null, { orderClose: null }, { orderClose: { userErrors: [{ message: "no" }] } }, { order: { email: null } }]) {
      expect(normalizeError(res({ data, errors: [denied] })).messages.join(" ")).not.toContain("made this change");
    }
  });

  it("SHOP-5.2 names the input a user error is about", () => {
    const body = { data: { productCreate: { userErrors: [{ field: ["product", "title"], message: "Title can't be blank" }, { field: null, message: "Nope" }] } } };
    expect(normalizeError(res(body))).toMatchObject({ category: "validation", messages: ["product.title: Title can't be blank", "Nope"] });
  });

  it.each([
    [401, "invalid_credentials", "did not accept"],
    [402, "forbidden", "frozen"],
    [404, "not_found", "no store"],
    [423, "forbidden", "locked"],
    [503, "upstream", "HTTP 503"],
  ])("SHOP-5.4 SHOP-2.3 explains HTTP %i", (status, category, words) => {
    const error = normalizeError(res({ errors: "Detail" }, status));
    expect(error.category).toBe(category);
    expect(error.messages).toEqual([expect.stringContaining(words), ...(status === 404 ? [] : ["Detail"])]);
  });

  it.each([
    ["application_cannot_be_found", "no app with this client ID"],
    ["app_not_installed", "isn't installed"],
    ["shop_not_permitted", "same Shopify organization"],
    ["invalid_client", "did not accept"],
  ])("SHOP-2.2 explains the exchange error %s", (error, words) => {
    expect(normalizeError(res({ error, error_description: "x" }, 400))).toMatchObject({
      category: "invalid_credentials",
      messages: [expect.stringContaining(words)],
    });
  });

  it("SHOP-2.2 passes on the text of an exchange error it doesn't know", () => {
    expect(normalizeError(res({ error: "new_error", error_description: "Because." }, 400)).messages).toEqual([
      "Shopify did not accept these credentials.",
      "Because.",
    ]);
  });
});
