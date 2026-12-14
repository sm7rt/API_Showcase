import { describe, expect, it } from "vitest";
import { applyCursor, nextCursor } from "./cursor";
import balancesList from "./fixtures/balances-list.json";
import transfersList from "./fixtures/transfers-list.json";

const res = (body: unknown) => ({ status: 200, headers: {}, body });

describe("Finix cursor", () => {
  it("FINIX-4.2 reads page.next_cursor from a full page (real transfers page)", () => {
    expect(nextCursor(res(transfersList))).toEqual({ next: transfersList.page.next_cursor });
  });

  it("FINIX-4.2 reports no next page when the page is short, even with a cursor (real balances page)", () => {
    expect(balancesList.page.next_cursor).toBeTruthy();
    expect(nextCursor(res(balancesList))).toEqual({});
  });

  it("FINIX-4.2 reports no next page for a null cursor or an empty page", () => {
    expect(nextCursor(res({ page: { limit: 2, next_cursor: null } }))).toEqual({});
    expect(nextCursor(res({ page: { limit: 2, next_cursor: "X" } }))).toEqual({});
    expect(nextCursor(res(null))).toEqual({});
  });

  it("FINIX-3.3 sets after_cursor or before_cursor, replacing any previous one", () => {
    const req = { method: "GET" as const, path: "/transfers", query: { limit: "20", before_cursor: "old" } };
    expect(applyCursor(req, { after: "TR2" }).query).toEqual({ limit: "20", after_cursor: "TR2" });
    expect(applyCursor(req, { before: "TR1" }).query).toEqual({ limit: "20", before_cursor: "TR1" });
    expect(req.query).toEqual({ limit: "20", before_cursor: "old" });
  });
});
